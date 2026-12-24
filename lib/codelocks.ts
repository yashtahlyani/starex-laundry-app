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

export class CodelocksError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly status: number,
  ) {
    super(message);
    this.name = "CodelocksError";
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
  id: string;
  label: string;
  hours: number | null;
  multiUse: boolean;
  /** e.g. "OnTheHour", "StartOfDay", or null for no restriction. */
  restrictedStartTime: string | null;
  applyDst: boolean;
};

export function isConfigured(): boolean {
  return !!process.env.CODELOCKS_API_KEY?.trim();
}

function apiKey(): string {
  const key = process.env.CODELOCKS_API_KEY?.trim();
  if (!key) {
    throw new CodelocksError("CODELOCKS_API_KEY is not set", "no_api_key", 500);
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
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.authenticated !== false) headers["x-api-key"] = apiKey();

  let res: Response;
  try {
    res = await fetch(url, { headers, cache: "no-store" });
  } catch (err: any) {
    // Never let a network error carry the URL into a log with the key in it.
    throw new CodelocksError(`Codelocks unreachable: ${err?.message ?? "network error"}`, "network", 503);
  }

  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }

  if (!res.ok) {
    const code = body?.error?.code ?? body?.code ?? null;
    const message = body?.error?.message ?? body?.message ?? text.slice(0, 200) ?? res.statusText;
    throw new CodelocksError(`Codelocks ${res.status}: ${message}`, code, res.status);
  }
  return body as T;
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

const STUB_DURATIONS: Duration[] = [
  { id: "stub-1h",   label: "1 hour (single use)",   hours: 1,   multiUse: false, restrictedStartTime: "OnTheHour", applyDst: true },
  { id: "stub-24h",  label: "24 hours (multi use)",  hours: 24,  multiUse: true,  restrictedStartTime: "OnTheHour", applyDst: true },
  { id: "stub-72h",  label: "72 hours (multi use)",  hours: 72,  multiUse: true,  restrictedStartTime: "OnTheHour", applyDst: true },
  { id: "stub-7d",   label: "7 days (multi use)",    hours: 168, multiUse: true,  restrictedStartTime: "StartOfDay", applyDst: true },
];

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

  const body = await call<any>(url);
  const code = body?.netcode ?? body?.code ?? body?.data?.netcode;
  if (!code) {
    throw new CodelocksError("Codelocks returned no code", "empty_response", 502);
  }

  return {
    code: String(code),
    validFrom: start,
    validUntil,
    ref: body?.reference ?? body?.ref ?? null,
    dstEnabled: body?.lock?.dst_enabled ?? null,
    stub: false,
  };
}

/** Free — utility plane. The durations *this lock* will accept. */
export async function getDurations(accessRightUuid: string): Promise<Duration[]> {
  if (!isConfigured()) return STUB_DURATIONS;

  const body = await call<any>(
    `${UTILITY_BASE}/durations?dev_access_right_uuid=${encodeURIComponent(accessRightUuid)}`,
  );
  const rows: any[] = body?.durations ?? body?.data ?? [];
  return rows.map(r => ({
    id: String(r.id ?? r.duration_id),
    label: String(r.name ?? r.label ?? r.id),
    hours: r.hours != null ? Number(r.hours) : null,
    multiUse: r.multi_use === true || r.multi_use === "Yes" || /multi/i.test(String(r.type ?? "")),
    restrictedStartTime: r.restricted_start_time ?? r.rules?.restricted_start_time ?? null,
    applyDst: r.rules?.apply_dst === "Yes" || r.apply_dst === true,
  }));
}

/** Free — utility plane. A zero balance is a total outage in every building. */
export async function getBalance(): Promise<number | null> {
  if (!isConfigured()) return null;
  const body = await call<any>(`${UTILITY_BASE}/balance`);
  const n = body?.balance ?? body?.credits ?? body?.data?.balance;
  return n == null ? null : Number(n);
}

/** Free — utility plane. Which organisation this key belongs to. */
export async function whoami(): Promise<unknown> {
  return call(`${UTILITY_BASE}/whoami`);
}

/**
 * Free and unauthenticated — is the service up at all.
 *
 * Deliberately not routed through `call()`: the answer is plain text, and a
 * 200 alone is not evidence of health. A captive portal, a proxy error page
 * or a parked domain all return 200 with a body, so the body is what is
 * checked. No key is sent, so this stays honest about Codelocks rather than
 * about our own credentials.
 */
export async function ping(): Promise<boolean> {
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
  sequence: string; timeCode: string | null; randomId: string | null;
}> {
  const url = `${UTILITY_BASE}/init`
    + `?model=${LOCK_MODEL}`
    + `&timezone=${encodeURIComponent(LOCK_TIMEZONE)}`
    + `&random_id=true`;
  const body = await call<any>(url);
  return {
    sequence: String(body?.sequence ?? body?.init_sequence ?? ""),
    timeCode: body?.time_code ?? null,
    randomId: body?.random_id ?? null,
  };
}
