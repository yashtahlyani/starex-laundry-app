import { createHash } from "crypto";

/**
 * Codelocks Connect API v4 — NetCode generation for the locker banks.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * TERMS OF SERVICE — READ BEFORE ADDING A CALL
 *
 * The Codelocks API licence requires that an application "makes only
 * on-demand, human originated, requests to the API and that no use of
 * automated or scheduled requests is made".
 *
 * Every function here that spends a credit must therefore be reached from a
 * request a person just caused: a resident pressing "Generate my code", or a
 * driver tapping "Loaded". It is a breach to:
 *
 *   - pre-generate tomorrow's codes on a cron,
 *   - retry a failed call in a loop,
 *   - poll the balance on a timer (page-load is fine, a timer is not),
 *   - warm or batch anything.
 *
 * Codelocks may terminate access at their sole discretion, with no notice,
 * where usage "adversely affects the service". This is the kind of constraint
 * a later performance optimisation breaks without noticing, which is why it
 * is at the top of the file rather than in a document.
 * ───────────────────────────────────────────────────────────────────────────
 *
 * TWO PLANES, TWO QUOTAS
 *
 *   /n/4/…   NetCode plane  — spends pay-as-you-go credits (~$0.26 USD each)
 *   /u/4/…   Utility plane  — separate quota, spends no credits
 *
 * So balance and duration lookups are free and may be called on an admin page
 * load; only `issueNetCode` costs money.
 *
 * HOW A LOCK IS ADDRESSED
 *
 * Not by serial number. By `dev_access_right_uuid` — a grant, issued to our
 * organisation with a `developer_share_key`. One API key covers every lock we
 * have been granted (confirmed with Codelocks, 14 Dec 2026), so the key is a
 * single server-side secret and the per-lock identity lives in the database
 * next to the compartment. See supabase/2026-12-15-locker-banks.sql.
 *
 * STUB MODE
 *
 * With no CODELOCKS_API_KEY set, every function below runs against an
 * in-process fake that mimics the documented behaviour — including returning
 * the *same* digits for identical parameters. This is deliberate and load
 * bearing: it lets the entire resident journey be built and tested before the
 * developer application is approved and before a lock exists, and going live
 * is then one environment variable. A stub code is always marked `stub: true`
 * so nothing can mistake it for a code that opens a real door.
 */

const API_HOST = "https://api-connect.codelocks.io";
const NETCODE_BASE = `${API_HOST}/n/4`;
const UTILITY_BASE = `${API_HOST}/u/4`;

/**
 * The only endpoint on this API that answers without a key.
 *
 * It sits at the ROOT, not on either versioned plane, and it answers in plain
 * text: `healthy`. Probed against the live service 25 Dec 2026, which is how
 * the mistake below came to light.
 *
 *   GET /ping        -> 200 "healthy"
 *   GET /u/4/ping    -> 403 {"message":"Forbidden"}
 *   GET /n/4/ping    -> 403 {"message":"Missing Authentication Token"}
 *
 * The two 403s are not the same answer. API Gateway says "Missing
 * Authentication Token" when nothing is routed at that path at all, and
 * "Forbidden" when a route exists but the API key is absent or rejected. So
 * /u/4/ping is a real endpoint that needs the key, and calling it
 * unauthenticated -- which is what this file used to do -- could only ever
 * return false. A health check that is wired to fail reports an outage at
 * Codelocks during every one of our own outages, and the person reading it
 * goes looking in the wrong building.
 */
const HEALTH_URL = `${API_HOST}/ping`;

/** The model fitted in our banks. KL1060C2 returns 7-digit codes, no prefix. */
export const LOCK_MODEL = "KL1060C2" as const;

/** Every lock we own is initialised to this zone. See §6.6 of the plan. */
export const LOCK_TIMEZONE = "America/Toronto" as const;

/**
 * Every Codelocks error is a flat object of exactly three keys:
 *
 *   { "error": "unknown_model", "error_code": "C7240", "message": "..." }
 *
 * `error` is the stable machine-readable NAME and is what the documentation
 * says to branch on. `error_code` is the C-number to quote to support.
 * `message` is written for people and "may be reworded at any time. Do not
 * parse it."
 *
 * This file used to read `body.error.code`, treating `error` as an object. It
 * is a string, so `.code` was always undefined and EVERY CodelocksError was
 * constructed with `code: null` -- which meant nothing could branch on a
 * Codelocks failure, however carefully it was written to.
 *
 * A request the API gateway refuses before it reaches Codelocks -- a missing
 * or invalid key, most often -- returns the gateway's own body, which carries
 * only `message`. Those arrive with `name` and `code` null, which is why the
 * HTTP status is always kept too.
 */
export class CodelocksError extends Error {
  constructor(
    message: string,
    /** The C-number, e.g. "C7121". Null on gateway-level refusals. */
    readonly code: string | null,
    readonly status: number,
    /** The stable machine name, e.g. "start_not_permitted". Branch on this. */
    readonly name_: string | null = null,
    /** The X-Request-Id to quote to Codelocks Support. */
    readonly requestId: string | null = null,
  ) {
    super(message);
    this.name = "CodelocksError";
  }

  /** 502s are documented "safe to retry"; 500s and 4xx are not. */
  get retryable(): boolean {
    return this.status === 502 || this.status === 429;
  }
}

export type NetCode = {
  /** 7 digits for KL1060C2, no prefix. Treat as a secret. */
  code: string;
  /** Toronto wall-clock window the code is valid for. */
  validFrom: Date;
  validUntil: Date;
  /** Codelocks' own reference, kept for billing reconciliation. */
  ref: string | null;
  /** Reported by the API per lock — asserted at install. */
  dstEnabled: boolean | null;
  /** True when this came from the stub and opens nothing. */
  stub: boolean;
};

export type Duration = {
  /** `duration_id`. An INTEGER in the API; carried as a string for storage. */
  id: string;
  label: string;
  /** Total validity in hours: days * 24 + hours. Null only if both absent. */
  hours: number | null;
  /**
   * Whether one code can lock the door and later reopen it.
   *
   * The API publishes no `multi_use` field. What it publishes is
   * `mode.sub_mode` on a duration and `submode` ("alltime" / "onetime") on a
   * generated code, so single use is identified by NAME, not by a boolean.
   * This is therefore "not provably single-use" rather than "provably
   * multi-use" -- see pickDuration() in locker.service.ts for why that
   * direction is the safe one.
   */
  multiUse: boolean;
  /** `mode.sub_mode` verbatim, so a real value can be matched on later. */
  subMode: string | null;
  /** e.g. "OnTheHour", "StartOfDay", or null for no restriction. */
  restrictedStartTime: string | null;
  applyDst: boolean;
  /** Whether the platform converts the start time to UTC when generating. */
  convertToUtc: boolean;
};

export function isConfigured(): boolean {
  return !!process.env.CODELOCKS_API_KEY?.trim();
}

function apiKey(): string {
  const key = process.env.CODELOCKS_API_KEY?.trim();
  if (!key) {
    throw new CodelocksError("CODELOCKS_API_KEY is not set", null, 500, "no_api_key");
  }
  return key;
}

/**
 * Codelocks ask that support requests quote only the first or last few
 * characters of a key. Nothing may log the whole thing — including an error
 * handler that helpfully dumps request headers.
 */
export function keyFingerprint(): string {
  const key = process.env.CODELOCKS_API_KEY?.trim();
  if (!key) return "unset";
  return `${key.slice(0, 4)}…${key.slice(-2)}`;
}

// ── Time ────────────────────────────────────────────────────────────────────

/**
 * The API takes `start` as the lock's own local wall-clock time, formatted
 * "YYYY-MM-DD hh:mm". The lock is held on Toronto *standard* time and the
 * platform applies the daylight-saving shift itself at generation (each
 * duration carries `rules.apply_dst`), so what we send is plain Toronto
 * wall-clock — not UTC, and not a manually un-shifted time.
 *
 * This is the one place that assumption lives. It is question 12 on the
 * Codelocks call; if the answer differs, this function is the only thing that
 * changes.
 */
export function formatStart(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LOCK_TIMEZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find(p => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/**
 * The latest start a duration will actually accept, at or before `now`.
 *
 * `restricted_start_time` is not advice. v4 enforces it at generation and
 * rejects a violating start outright with C7121 -- and the documented
 * catalogue for this model attaches `StartOfDay` to the longer durations,
 * which are exactly the ones our booking flow prefers. Rounding every start
 * to the hour and then asking for a StartOfDay duration is therefore not a
 * corner case: it is what the service did by default, and it would have
 * failed on the first real booking with a credit already committed.
 *
 * Rounding DOWN, never up, for both rules. A code that is not valid yet is
 * worse than a shorter window: she is standing at the bank with a bag now.
 */
export function startForRule(now: Date, rule: string | null): Date {
  if (/startofday/i.test(rule ?? "")) return startOfLockDay(now);
  // OnTheHour, and anything unrecognised -- the top of the hour satisfies
  // every rule published for this model, so it is the safe default for a
  // value we have not seen before.
  return roundStartDown(now);
}

/** Midnight at the start of `now`'s day, in the lock's own zone. */
export function startOfLockDay(d: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LOCK_TIMEZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
  return new Date(d.getTime() - get("hour") * 3600_000 - get("minute") * 60_000 - get("second") * 1000);
}

/**
 * How many hours of a duration are still usable if we start it now.
 *
 * A seven-day code on a `StartOfDay` rule, requested at 23:00, does not give
 * her seven days -- it gives her six days and one hour, because the window
 * opened at midnight and an hour of it is already spent. Choosing between
 * durations on their nominal length rather than their remaining length is how
 * a window that looks generous on paper turns out to be shorter than the
 * turnaround it has to cover.
 */
export function usableHours(now: Date, d: Duration): number {
  if (d.hours == null) return 0;
  const start = startForRule(now, d.restrictedStartTime);
  const endMs = start.getTime() + d.hours * 3600_000;
  return Math.max(0, (endMs - now.getTime()) / 3600_000);
}

/**
 * Round a start time down to the top of its hour, in Toronto.
 *
 * Durations carry a `restricted_start_time` rule — commonly `OnTheHour` — and
 * it is enforced at generation, not rounded for us: a request for 14:58
 * against an `OnTheHour` duration is rejected outright with
 * `C7121 start_not_permitted`.
 *
 * Rounding *down* rather than to the nearest hour is deliberate. A resident
 * who books at 14:58 and is handed a code valid from 15:00 has a code that
 * does not work yet, standing at the bank, holding a bag. Duration costs
 * nothing, so we always start earlier and run longer.
 */
export function roundStartDown(d: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LOCK_TIMEZONE, minute: "2-digit", second: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
  return new Date(d.getTime() - get("minute") * 60_000 - get("second") * 1000);
}

// ── Transport ───────────────────────────────────────────────────────────────

async function call<T>(url: string, opts: { authenticated?: boolean } = {}): Promise<T> {
  return (await callWithMeta<T>(url, opts)).body;
}

async function callWithMeta<T>(
  url: string,
  opts: { authenticated?: boolean; method?: string; json?: unknown } = {},
): Promise<{ body: T; requestId: string | null }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.authenticated !== false) headers["x-api-key"] = apiKey();
  if (opts.json !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
      cache: "no-store",
    });
  } catch (err: any) {
    // Never let a network error carry the URL into a log with the key in it.
    throw new CodelocksError(`Codelocks unreachable: ${err?.message ?? "network error"}`, null, 503, "network");
  }

  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }

  // Documented on every endpoint and the only reference Codelocks Support can
  // trace a NetCode request by, so it is carried on the error rather than
  // being lost with the Response object.
  const requestId = res.headers.get("x-request-id");

  if (!res.ok) {
    const code = typeof body?.error_code === "string" ? body.error_code : null;
    const name = typeof body?.error === "string" ? body.error : null;
    const message = body?.message ?? text.slice(0, 200) ?? res.statusText;
    throw new CodelocksError(
      `Codelocks ${res.status}${code ? ` ${code}` : ""}${name ? ` ${name}` : ""}: ${message}`,
      code, res.status, name, requestId,
    );
  }
  return { body: body as T, requestId };
}

/**
 * Read a Codelocks wall-clock string ("YYYY-MM-DD hh:mm") back into a Date.
 *
 * The API states plainly that these are "the lock's local wall-clock time,
 * with no timezone conversion", so this is the exact inverse of formatStart:
 * the same string, read in the same zone it was written in. Offsets are
 * resolved by asking the formatter rather than assuming one, because Toronto
 * is -05:00 for the installs happening now and -04:00 half the year, and a
 * hardcoded guess would silently shift every window by an hour in May.
 *
 * Returns null on anything unexpected, so a caller can fall back to its own
 * arithmetic rather than producing a confidently wrong expiry.
 */
export function parseLockTime(wall: string | null | undefined): Date | null {
  if (typeof wall !== "string") return null;
  const m = wall.trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as number[];

  // Start from the naive UTC reading, then correct by the zone's offset at
  // that instant. One iteration is enough away from the switchover minute,
  // and a second settles the hour either side of it.
  let guess = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const seen = formatStart(new Date(guess));
    const want = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      + ` ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    if (seen === want) return new Date(guess);
    const seenMs = Date.UTC(
      Number(seen.slice(0, 4)), Number(seen.slice(5, 7)) - 1, Number(seen.slice(8, 10)),
      Number(seen.slice(11, 13)), Number(seen.slice(14, 16)),
    );
    guess += Date.UTC(y, mo - 1, d, h, mi) - seenMs;
  }
  return formatStart(new Date(guess)) ===
    `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      + ` ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`
    ? new Date(guess) : null;
}

// ── The stub ────────────────────────────────────────────────────────────────

/**
 * Deterministic 7-digit code, mirroring the documented real behaviour that
 * identical parameters return identical digits. Faithfulness matters here:
 * if the stub returned something random, the resend path would look correct
 * in testing and double-charge in production.
 */
function stubCode(accessRightUuid: string, start: string, durationId: string): string {
  const h = createHash("sha256").update(`${accessRightUuid}|${start}|${durationId}`).digest();
  const n = h.readUInt32BE(0) % 10_000_000;
  return String(n).padStart(7, "0");
}

/**
 * Built by running the documented response shape through the real parser, so
 * the stub cannot drift away from the thing it stands in for. Ids 1 and 25
 * are the two the documentation itself shows for KL1060C2.
 */
const STUB_DURATION_ROWS = [
  { duration_id: 1,  duration: { days: 0, hours: 1 },  mode: { name: "NetCode", sub_mode: "Standard" },
    rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "OnTheHour" } },
  { duration_id: 24, duration: { days: 0, hours: 24 }, mode: { name: "NetCode", sub_mode: "Standard" },
    rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "OnTheHour" } },
  { duration_id: 25, duration: { days: 1, hours: 0 },  mode: { name: "NetCode", sub_mode: "Standard" },
    rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "StartOfDay" } },
  { duration_id: 27, duration: { days: 3, hours: 0 },  mode: { name: "NetCode", sub_mode: "Standard" },
    rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "OnTheHour" } },
  { duration_id: 31, duration: { days: 7, hours: 0 },  mode: { name: "NetCode", sub_mode: "Standard" },
    rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "StartOfDay" } },
];

const STUB_DURATIONS: Duration[] = STUB_DURATION_ROWS.map(parseDuration);

// ── The API ─────────────────────────────────────────────────────────────────

/**
 * Issue a NetCode. **Spends one credit.** Human-originated requests only.
 *
 * In NetCode Public mode (Program 21·3) the compartment sits unlocked, this
 * code *locks* it, and re-entering the same code opens it again — which is
 * why one multi-use code covers both halves of a leg and why an order costs
 * 2 credits rather than 3.
 */
export async function issueNetCode(opts: {
  accessRightUuid: string;
  start: Date;
  durationId: string;
  /** Only used to compute validUntil for our own records. */
  durationHours: number;
}): Promise<NetCode> {
  const start = roundStartDown(opts.start);
  const startStr = formatStart(start);
  const validUntil = new Date(start.getTime() + opts.durationHours * 3600_000);

  if (!isConfigured()) {
    return {
      code: stubCode(opts.accessRightUuid, startStr, opts.durationId),
      validFrom: start,
      validUntil,
      ref: null,
      dstEnabled: null,
      stub: true,
    };
  }

  const url = `${NETCODE_BASE}/${encodeURIComponent(opts.accessRightUuid)}/netcode`
    + `?start=${encodeURIComponent(startStr)}`
    + `&duration=${encodeURIComponent(opts.durationId)}`;

  const { body, requestId } = await callWithMeta<any>(url);

  // `netcode` already carries the model's prefix and is what she types;
  // `raw_netcode` is the same digits without it. KL1060C2 has no prefix, so
  // for our banks they are identical -- but taking `netcode` means a bank of
  // a different model would still be handed something enterable.
  const code = body?.netcode ?? body?.raw_netcode;
  if (!code) {
    throw new CodelocksError("Codelocks returned no code", null, 502, "empty_response", requestId);
  }

  // The API returns the window it actually granted. Preferring our own
  // arithmetic over its answer is how a code comes to be described to a
  // customer as valid for longer than the lock will honour -- so the
  // authoritative values win, and our own are only the fallback.
  const apiFrom = parseLockTime(body?.valid_from);
  const apiUntil = parseLockTime(body?.expires_on);

  return {
    code: String(code),
    validFrom: apiFrom ?? start,
    validUntil: apiUntil ?? validUntil,
    // There is no `reference` field on this response. The reference Codelocks
    // Support traces a request by is the X-Request-Id header, which this used
    // to throw away while storing null in its place.
    ref: requestId,
    dstEnabled: typeof body?.lock?.dst_enabled === "boolean" ? body.lock.dst_enabled : null,
    stub: false,
  };
}

/**
 * Every lock our API key holds a grant on. Free — utility plane.
 *
 * `permissions` is the field that matters: holding a grant does not mean we
 * may generate codes for it. A grant without `netcode` fails at generation
 * with C7113, which is a round trip and a support call rather than a credit,
 * but it is also entirely checkable in advance.
 */
export async function listDeveloperLocks(): Promise<Array<{
  devAccessRightUuid: string;
  lockName: string;
  ownerName: string | null;
  model: string | null;
  permissions: string[];
  dstEnabled: boolean | null;
  status: string | null;
  canNetCode: boolean;
}>> {
  const body = await call<any>(`${UTILITY_BASE}/locks`);
  return (body?.locks ?? []).map((l: any) => {
    const permissions: string[] = Array.isArray(l?.permissions) ? l.permissions.map(String) : [];
    return {
      devAccessRightUuid: String(l?.dev_access_right_uuid ?? ""),
      lockName: String(l?.lock_name ?? ""),
      ownerName: l?.lock_owner_name ?? null,
      model: l?.lock_model_name ?? null,
      permissions,
      dstEnabled: typeof l?.is_dst_enabled === "boolean" ? l.is_dst_enabled : null,
      status: l?.status ?? null,
      canNetCode: permissions.includes("netcode") && l?.status === "Active",
    };
  });
}

/**
 * Register a lock we own and initialised ourselves, and get its grant back.
 *
 * This is the piece that was missing. Our locks are not shared with us by a
 * landlord -- Starex owns all six -- so there is nobody to paste a share key
 * into the Connect Portal on our behalf. POST /u/4/locks creates the lock
 * record and the developer access right in one call from the values kept at
 * initialisation, and returns the `dev_access_right_uuid` that every other
 * endpoint addresses the lock by.
 *
 * It is documented idempotent: registering the same lock again answers 200
 * with the same identifiers, so a retry after a timeout is safe and cannot
 * produce a second grant.
 *
 * `numeric_id` is sent as a string because leading zeros are significant --
 * a six-digit identifier of "042317" is not the number 42317.
 */
export async function registerLock(opts: {
  lockName: string;
  lockLocation: string;
  timeCode: string;
  numericId: string;
}): Promise<{
  lockUuid: string;
  devAccessRightUuid: string;
  lockName: string;
  model: string | null;
  status: string | null;
}> {
  const timeCode = toImportTimeCode(opts.timeCode);
  if (!timeCode) {
    throw new CodelocksError(
      `time_code "${opts.timeCode}" is neither YYYYMMDDHHMM nor the ten-digit form /init returns`,
      null, 422, "invalid_time_code",
    );
  }
  if (!/^\d{6}$/.test(opts.numericId)) {
    throw new CodelocksError(
      `numeric_id must be exactly six digits, got "${opts.numericId}"`,
      null, 422, "invalid_numeric_id",
    );
  }

  const { body, requestId } = await callWithMeta<any>(`${UTILITY_BASE}/locks`, {
    method: "POST",
    json: {
      lock_name: opts.lockName.slice(0, 100),
      lock_model: LOCK_MODEL,
      timezone: LOCK_TIMEZONE,
      lock_location: opts.lockLocation.slice(0, 100),
      time_code: timeCode,
      numeric_id: opts.numericId,
    },
  });

  const uuid = body?.dev_access_right_uuid;
  if (!uuid) {
    throw new CodelocksError(
      "Codelocks registered the lock but returned no access right",
      null, 502, "empty_response", requestId,
    );
  }
  return {
    lockUuid: String(body?.lock_uuid ?? ""),
    devAccessRightUuid: String(uuid),
    lockName: String(body?.lock_name ?? opts.lockName),
    model: body?.lock_model ?? null,
    status: body?.status ?? null,
  };
}

/** Free — utility plane. The durations *this lock* will accept. */
export async function getDurations(accessRightUuid: string): Promise<Duration[]> {
  if (!isConfigured()) return STUB_DURATIONS;

  const body = await call<any>(
    `${UTILITY_BASE}/durations?dev_access_right_uuid=${encodeURIComponent(accessRightUuid)}`,
  );
  const rows: any[] = body?.durations ?? [];
  return rows.map(parseDuration);
}

/**
 * One row of GET /u/4/durations.
 *
 *   { "duration_id": 25,
 *     "duration": { "days": 1, "hours": 0 },
 *     "mode": { "name": "NetCode", "sub_mode": "Standard" },
 *     "rules": { "apply_dst": "Yes", "convert_to_utc": "No",
 *                "restricted_start_time": "StartOfDay" } }
 *
 * THE LENGTH IS SPLIT ACROSS TWO FIELDS. This file used to read `r.hours`,
 * which does not exist at the top level, so every duration came back with
 * `hours: null` -- and a 24-hour duration is `{days: 1, hours: 0}`, so even
 * reading `duration.hours` alone would call a full day "zero hours". Both
 * halves have to be added, or the selection logic in locker.service.ts is
 * choosing between windows it believes are all empty.
 */
function parseDuration(r: any): Duration {
  const days = Number(r?.duration?.days ?? 0);
  const hrs = Number(r?.duration?.hours ?? 0);
  const total = days * 24 + hrs;
  const subMode = r?.mode?.sub_mode != null ? String(r.mode.sub_mode) : null;
  const label = `${days ? `${days}d ` : ""}${hrs ? `${hrs}h` : days ? "" : "0h"}`.trim()
    + (subMode ? ` (${subMode})` : "");

  return {
    id: String(r?.duration_id),
    label,
    hours: Number.isFinite(total) && (r?.duration?.days != null || r?.duration?.hours != null)
      ? total : null,
    // Only a sub-mode that NAMES single use disqualifies a duration.
    multiUse: !/one.?time|single.?use/i.test(subMode ?? ""),
    subMode,
    restrictedStartTime: r?.rules?.restricted_start_time ?? null,
    applyDst: r?.rules?.apply_dst === "Yes",
    convertToUtc: r?.rules?.convert_to_utc === "Yes",
  };
}

/** Free — utility plane. A zero balance is a total outage in every building. */
export async function getBalance(): Promise<number | null> {
  if (!isConfigured()) return null;
  const body = await call<any>(`${UTILITY_BASE}/balance`);
  const n = body?.balance ?? body?.credits ?? body?.data?.balance;
  return n == null ? null : Number(n);
}

/**
 * Free — utility plane. Is this key live, and whose is it.
 *
 * Answers 200 with `"valid": false` when the key resolves to no organisation,
 * rather than an error status, so the BODY is what decides. Returning the raw
 * response invited every caller to treat "the call did not throw" as "the key
 * works", which is exactly the case this endpoint exists to catch.
 *
 * `developer_share_key` is the string a lock owner pastes into the Connect
 * Portal to grant us a lock, and POST /u/4/locks refuses with C7201 unless
 * the account has one, so it is surfaced here rather than hidden in a blob.
 */
export async function whoami(): Promise<{
  valid: boolean;
  orgName: string | null;
  keyStatus: string | null;
  shareKey: string | null;
}> {
  const body = await call<any>(`${UTILITY_BASE}/whoami`);
  return {
    valid: body?.valid === true,
    orgName: body?.org?.name ?? null,
    keyStatus: body?.key?.status ?? null,
    shareKey: body?.key?.developer_share_key ?? null,
  };
}

/**
 * Is the service up.
 *
 * The documentation calls GET /u/4/ping "the only unauthenticated endpoint -
 * no API key is required", but its own cURL example sends the key, and probed
 * live on 25 Dec 2026 without one it answers 403 Forbidden. The gateway wants
 * the header even though the endpoint behind it does not. So: the documented
 * endpoint when a key is configured, and the undocumented root health check
 * when there is none, which answers plain "healthy" and lets stub-mode
 * installs still see whether Codelocks is reachable.
 *
 * A 200 alone is never taken as healthy. A captive portal, a proxy error page
 * and a parked domain all return 200 with a body, so the body is read.
 */
export async function ping(): Promise<boolean> {
  if (isConfigured()) {
    try {
      const body = await call<any>(`${UTILITY_BASE}/ping`);
      return body?.status === "ok";
    } catch {
      return false;
    }
  }
  try {
    const res = await fetch(HEALTH_URL, {
      headers: { Accept: "text/plain" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    return /healthy/i.test((await res.text()).trim());
  } catch {
    return false;
  }
}

/**
 * The Program 20 initialisation sequence for a new lock. **Install only.**
 *
 * Three things make this dangerous to get wrong, all covered in §5 of
 * LOCKER-PROGRAM-PLAN.md and repeated here because this is where someone will
 * actually be looking:
 *
 *  1. Typing the sequence SETS THE LOCK'S CLOCK. Fetch it standing at the
 *     lock, not the night before — a sequence entered an hour late leaves the
 *     clock an hour out and every NetCode that lock ever receives is wrong.
 *  2. A lock accepts initialisation ONCE. Fixing it means a factory reset.
 *  3. `random_id` must be true. Without it, locks sharing a timecode accept
 *     each other's NetCodes — six doors fitted the same afternoon is exactly
 *     that case, and a code for B-01 would open H-03.
 */
export async function initSequence(): Promise<{
  sequence: string;
  timeCode: string | null;
  /** The same timecode as YYYYMMDDHHMM, which is what Add Lock wants. */
  timeCodeForImport: string | null;
  randomId: string | null;
  defaultMasterCode: string | null;
  netCodeLength: number | null;
  netCodePrefix: string | null;
  format: string | null;
}> {
  const url = `${UTILITY_BASE}/init`
    + `?model=${LOCK_MODEL}`
    + `&timezone=${encodeURIComponent(LOCK_TIMEZONE)}`
    + `&random_id=true`;
  const body = await call<any>(url);

  // THE RESPONSE IS TWO NESTED OBJECTS, `model` and `init`. This function used
  // to read `body.sequence`, `body.time_code` and `body.random_id` at the top
  // level, where none of them exist -- so it returned an empty sequence and
  // two nulls every single time. It went unnoticed because the one lock that
  // has been initialised was done from the Connect portal by hand, not
  // through this code.
  const init = body?.init ?? {};
  const model = body?.model ?? {};
  const timeCode = init.time_code != null ? String(init.time_code) : null;

  return {
    sequence: String(init.init_seq ?? ""),
    timeCode,
    timeCodeForImport: toImportTimeCode(timeCode),
    randomId: init.random_id != null ? String(init.random_id) : null,
    defaultMasterCode: init.default_master_code != null ? String(init.default_master_code) : null,
    netCodeLength: model.net_code_length != null ? Number(model.net_code_length) : null,
    netCodePrefix: model.net_code_prefix ?? null,
    format: init.init_seq_format ?? null,
  };
}

/**
 * Bridge a quiet incompatibility between two endpoints of the same API.
 *
 * GET /u/4/init returns `time_code: "2502061413"` -- ten digits, yyMMddHHmm.
 * POST /u/4/locks wants `time_code` as `YYYYMMDDHHMM` or `YYYY/MM/DD/HH:mm`,
 * and its own example shows `"202502061413"` -- twelve digits. Handing the
 * init value straight to Add Lock is rejected as C7246 invalid_time_code, and
 * the obvious fix of "it is probably fine" costs a factory reset to retry,
 * because a lock accepts initialisation once.
 *
 * Two digits are expanded to 20xx. These locks are being installed in 2026
 * and a KitLock is not going to outlive the century.
 */
export function toImportTimeCode(timeCode: string | null): string | null {
  if (!timeCode) return null;
  const digits = timeCode.replace(/\D/g, "");
  if (digits.length === 12) return digits;
  if (digits.length === 10) return `20${digits}`;
  return null;
}
