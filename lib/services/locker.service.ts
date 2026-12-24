import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LockerRepository,
  type CompartmentKind,
  type CompartmentRow,
  type LockerSiteRow,
  type SiteAvailability,
} from "@/lib/repositories/locker.repository";
import {
  issueNetCode, getDurations, isConfigured, CodelocksError,
  startForRule, usableHours,
  type Duration, type NetCode,
} from "@/lib/codelocks";
import { encryptCode, decryptCode, codeLast2 } from "@/lib/lockerCrypto";

/**
 * The locker journey, end to end.
 *
 * ───────────────────────────────────────────────────────────────────────────
 * HOW A COMPARTMENT IS ACTUALLY USED  (owner, 15 Dec 2026 — read this first)
 *
 *   1. She books.        → a door is held, ONE NetCode is issued and sent to
 *                          her by WhatsApp and email.
 *   2. She drops off.    → she types that code, which LOCKS the door.
 *   3. The driver calls. → he opens it with the lock's MASTER CODE, not a
 *                          NetCode. This costs nothing and needs no API call.
 *                          He takes the bag, and the door goes straight back
 *                          to the pool — "until the locker can be used by
 *                          anyone".
 *   4. Clean laundry.    → he puts it in whichever door is free, which may be
 *                          a DIFFERENT one, and that generates the SECOND
 *                          NetCode. She is told which locker and which code.
 *   5. She collects.     → the door returns to the pool.
 *
 * Two credits an order, which is the number the owner costed the programme on.
 *
 * WHY THE "DIFFERENT DOOR" DETAIL IS LOAD BEARING. An earlier version of this
 * service held one compartment for the whole cycle, drop-off through
 * collection. That is wrong, and expensively so: it left a door standing empty
 * for the 24–48h the laundry was at the shop. Releasing it at collection
 * roughly DOUBLES the capacity of every bank — a 6-door bank sustains about 6
 * orders a day rather than 3. It also means `orders.locker_compartment_id`
 * changes during an order's life and is null in between, and that each
 * `locker_codes` row remembers the door it was issued for rather than trusting
 * the order's current one.
 *
 * THE MASTER CODE IS NOT IN THIS CODEBASE, AND MUST NEVER BE. It is the
 * driver's, kept on the lock and in his head. It is not in the database, not
 * in an environment variable, and never sent anywhere. A master code in a
 * table is a master key to every door in every building we operate.
 * ───────────────────────────────────────────────────────────────────────────
 *
 * Three operations spend money and the rest do not. The asymmetry is the whole
 * safety property of this file:
 *
 *   issueDropoffCode()  — allocates a door, SPENDS A CREDIT.
 *   issueReturnCode()   — allocates a door, SPENDS A CREDIT.
 *   collectFromLocker() — driver's Master code. Spends nothing, calls nothing.
 *   storedCode()        — reads the database. Spends nothing, calls nothing.
 *
 * Getting the last one wrong is the expensive failure mode in this product:
 * the Codelocks API returns the *same digits* for identical parameters, so a
 * resend implemented as a regenerate looks perfect in testing, works correctly
 * for the customer, and silently bills $0.26 every time anyone presses it.
 * There is no symptom until the statement arrives.
 */

/**
 * How long a code stays live.
 *
 * Generous on purpose. One credit buys an hour or seven days — duration is
 * free — so the only thing a tight window can achieve is stranding someone who
 * came home later than she meant to. 72 hours covers a drop-off, our 24–48h
 * turnaround, and a weekend.
 */
const WINDOW_HOURS = 72;

/**
 * How long a door may sit busy before the nightly check calls it out. A drop
 * off and a collection normally happen on consecutive days, so 24h is already
 * generous; past that something has gone wrong — she never came, the driver
 * missed the door, or a state change failed halfway.
 */
const STALE_AFTER_HOURS = 24;

/**
 * Below this many credits the owner gets told. Each order spends two, so 20
 * credits is ten more orders — a few days' warning, which is enough time to
 * top up before a customer meets an empty balance at the door.
 */
export const LOW_CREDIT_THRESHOLD = 20;

/** Don't send the same low-credit warning more than once in this many hours. */
const LOW_CREDIT_QUIET_HOURS = 12;

export type IssuedCode = {
  compartmentLabel: string;
  compartmentKind: CompartmentKind;
  code: string;
  validFrom: Date;
  validUntil: Date;
  /** True when no Codelocks key is configured — this code opens nothing. */
  stub: boolean;
};

export class LockerFullError extends Error {
  constructor(readonly site: LockerSiteRow) {
    super(`Every locker at ${site.building} is in use`);
    this.name = "LockerFullError";
  }
}

export class NotALockerOrderError extends Error {
  constructor(orderCode: string) {
    super(`Order ${orderCode} was not booked at a locker`);
    this.name = "NotALockerOrderError";
  }
}

export class LockerService {
  private readonly repo: LockerRepository;

  constructor(private readonly db: SupabaseClient) {
    this.repo = new LockerRepository(db);
  }

  // ── Public directory ──────────────────────────────────────────────────────

  /**
   * The public directory. Pass includeInactive only behind an admin check:
   * it is how staff walk a bank before its sign goes up.
   */
  listAvailability(opts?: { includeInactive?: boolean }): Promise<SiteAvailability[]> {
    return this.repo.availability(opts);
  }

  /**
   * Banks listed as coming soon. Never bookable: they have no doors, and no
   * path from here reaches the allocator. The directory is the only caller.
   */
  listAnnounced(): Promise<LockerSiteRow[]> {
    return this.repo.listAnnouncedSites();
  }

  findSite(slug: string, opts?: { includeInactive?: boolean }): Promise<LockerSiteRow | null> {
    return this.repo.findSiteBySlug(slug, opts);
  }

  findSiteById(id: string): Promise<LockerSiteRow | null> {
    return this.repo.findSiteById(id);
  }

  async siteDoors(siteId: string) {
    const doors = await this.repo.listCompartments(siteId);
    // Never leak lock identity to a browser: dev_access_right_uuid, time_code
    // and random_id address and secure a real door. The page needs a label, a
    // size and whether it is free.
    return doors.map(d => ({
      label: d.label,
      kind: d.kind,
      free: d.state === "free",
      outOfService: d.state === "out_of_service",
    }));
  }

  // ── 1. She books ──────────────────────────────────────────────────────────

  /**
   * Allocate a compartment and issue her drop-off code. **Spends a credit.**
   *
   * Ordering is deliberate: claim the door first, then call Codelocks. If the
   * API call fails we release the door again, so a Codelocks outage costs us
   * nothing but an error message. Claiming second would mean paying for a code
   * and then discovering the bank was full.
   */
  async issueDropoffCode(opts: {
    site: LockerSiteRow;
    orderId: string;
    /** From the booking form's size field, so big orders get the tall bay. */
    preferKind?: CompartmentKind;
  }): Promise<IssuedCode> {
    return this.allocateAndIssue({
      site: opts.site,
      orderId: opts.orderId,
      preferKind: opts.preferKind,
      purpose: "dropoff",
      stateAfter: "awaiting_dropoff",
    });
  }

  // ── 3. The driver collects, with the Master code ───────────────────────────

  /**
   * The driver has opened the door with the lock's Master code and taken the
   * bag. **No API call, no credit, no code.**
   *
   * The door goes straight back to the pool, which is the owner's instruction
   * and the thing that doubles a bank's capacity. The order keeps its
   * `locker_site_id` — that is what says the laundry came from a locker and
   * that the minimum is waived — but loses its compartment, because for the
   * next day or two the laundry is at the shop and no door is holding it.
   */
  async collectFromLocker(opts: { orderId: string; actor: string }): Promise<{
    releasedLabel: string | null;
  }> {
    const compartment = await this.repo.compartmentForOrder(opts.orderId);
    if (!compartment) return { releasedLabel: null };

    await this.repo.setCompartmentState(compartment.id, "free");
    await this.db.from("orders")
      .update({ locker_compartment_id: null })
      .eq("id", opts.orderId);

    await this.repo.logEvent({
      compartmentId: compartment.id,
      siteId: compartment.site_id,
      orderId: opts.orderId,
      event: "collected",
      actor: opts.actor,
      detail: `${compartment.label} opened with the Master code and released to the pool`,
    });

    return { releasedLabel: compartment.label };
  }

  // ── 4. Clean laundry goes back in ─────────────────────────────────────────

  /**
   * The driver has put the clean laundry in a locker. **Spends a credit.**
   *
   * The door is whichever one is free now, not the one she used on the way in,
   * because that one went back to the pool when he collected and may well be
   * holding somebody else's washing. This is why the message to her has to name
   * the locker as well as the code — she cannot assume it is the same door, and
   * telling her the wrong one sends her pulling at a stranger's laundry.
   */
  async issueReturnCode(opts: {
    orderId: string;
    preferKind?: CompartmentKind;
  }): Promise<IssuedCode & { site: LockerSiteRow }> {
    const { data: order } = await this.db
      .from("orders")
      .select("id, code, locker_site_id")
      .eq("id", opts.orderId)
      .maybeSingle();

    if (!order?.locker_site_id) {
      throw new NotALockerOrderError(order?.code ?? opts.orderId);
    }
    const site = await this.repo.findSiteById(order.locker_site_id);
    if (!site) throw new NotALockerOrderError(order.code ?? opts.orderId);

    const issued = await this.allocateAndIssue({
      site,
      orderId: opts.orderId,
      preferKind: opts.preferKind,
      purpose: "pickup",
      stateAfter: "awaiting_pickup",
    });
    return { ...issued, site };
  }

  // ── 5. She collects ───────────────────────────────────────────────────────

  /** Her laundry is gone and the door is free again. Spends nothing. */
  async completePickup(opts: { orderId: string; actor: string }): Promise<void> {
    const compartment = await this.repo.compartmentForOrder(opts.orderId);
    if (!compartment) return;

    await this.repo.setCompartmentState(compartment.id, "free");
    await this.db.from("orders")
      .update({ locker_compartment_id: null })
      .eq("id", opts.orderId);

    await this.repo.logEvent({
      compartmentId: compartment.id,
      siteId: compartment.site_id,
      orderId: opts.orderId,
      event: "returned",
      actor: opts.actor,
      detail: `${compartment.label} collected by the customer and released`,
    });
  }

  /**
   * Staff override: hand a door back whatever state the software thinks it is
   * in. The lock cannot report anything, so a board nobody can correct decays
   * into a bank where the software believes every door is busy and every
   * resident finds them locked. This is the escape hatch that prevents that.
   */
  async forceFree(opts: { compartmentId: string; actor: string; reason?: string }): Promise<void> {
    const before = await this.repo.findCompartment(opts.compartmentId);
    await this.repo.setCompartmentState(opts.compartmentId, "free");
    if (before?.order_id) {
      await this.db.from("orders")
        .update({ locker_compartment_id: null })
        .eq("id", before.order_id);
    }
    await this.repo.logEvent({
      compartmentId: opts.compartmentId,
      siteId: before?.site_id ?? null,
      orderId: before?.order_id ?? null,
      event: "override",
      actor: opts.actor,
      detail: `forced free from "${before?.state ?? "unknown"}"${opts.reason ? ` — ${opts.reason}` : ""}`,
    });
  }

  /** Take a door out of service — flat battery, jammed, awaiting a part. */
  async setOutOfService(opts: { compartmentId: string; actor: string; reason?: string }): Promise<void> {
    const before = await this.repo.findCompartment(opts.compartmentId);
    await this.repo.setCompartmentState(opts.compartmentId, "out_of_service");
    await this.repo.logEvent({
      compartmentId: opts.compartmentId,
      siteId: before?.site_id ?? null,
      orderId: before?.order_id ?? null,
      event: "override",
      actor: opts.actor,
      detail: `out of service${opts.reason ? ` — ${opts.reason}` : ""}`,
    });
  }

  // ── Shared allocation + issue ─────────────────────────────────────────────

  private async allocateAndIssue(opts: {
    site: LockerSiteRow;
    orderId: string;
    preferKind?: CompartmentKind;
    purpose: "dropoff" | "pickup";
    stateAfter: "awaiting_dropoff" | "awaiting_pickup";
  }): Promise<IssuedCode> {
    // A resident with one shirt is better served by a cubby than a refusal, so
    // the preferred size is tried first and the other is still accepted.
    const preferKinds: CompartmentKind[] = opts.preferKind === "bag"
      ? ["bag", "hanging"]
      : ["hanging", "bag"];

    const compartment = await this.repo.claimCompartment({
      siteId: opts.site.id,
      orderId: opts.orderId,
      preferKinds,
      stateAfter: opts.stateAfter,
    });
    if (!compartment) throw new LockerFullError(opts.site);

    await this.repo.logEvent({
      compartmentId: compartment.id,
      siteId: opts.site.id,
      orderId: opts.orderId,
      event: "assigned",
      detail: `${compartment.label} (${compartment.kind}) for ${opts.purpose}`,
    });

    try {
      const issued = await this.issueFor(compartment, opts.orderId, opts.purpose);
      await this.db.from("orders")
        .update({ locker_compartment_id: compartment.id })
        .eq("id", opts.orderId);
      return {
        compartmentLabel: compartment.label,
        compartmentKind: compartment.kind,
        ...issued,
      };
    } catch (err) {
      // Hand the door back. A held compartment with no code is worse than no
      // booking: it is a door nobody can use and nobody knows why.
      await this.repo.setCompartmentState(compartment.id, "free");
      await this.repo.logEvent({
        compartmentId: compartment.id,
        siteId: opts.site.id,
        orderId: opts.orderId,
        event: "marked_free",
        detail: `released after code generation failed: ${(err as Error).message}`,
      });
      throw err;
    }
  }

  /** The only path that spends a credit. */
  private async issueFor(
    compartment: CompartmentRow,
    orderId: string,
    purpose: "dropoff" | "pickup",
  ): Promise<{ code: string; validFrom: Date; validUntil: Date; stub: boolean }> {
    const accessRight = compartment.dev_access_right_uuid;

    // With no API key the whole thing runs on the stub, and a compartment that
    // has never been installed has no access right. Both are development
    // states, and both must be impossible once a key exists — a real key with
    // an uninstalled lock means somebody marked a door live before fitting it.
    if (!accessRight && isConfigured()) {
      throw new CodelocksError(
        `Compartment ${compartment.label} has no dev_access_right_uuid — it was marked live before the lock was initialised`,
        null, 409, "not_installed",
      );
    }

    const duration = await this.pickDuration(compartment);

    // The start has to satisfy the chosen duration's own rule, not a blanket
    // round-to-the-hour: v4 rejects a violating start with C7121, and the
    // longer durations this flow prefers are the StartOfDay ones.
    const netcode: NetCode = await issueNetCode({
      accessRightUuid: accessRight ?? `stub:${compartment.id}`,
      start: startForRule(new Date(), duration.restrictedStartTime),
      durationId: duration.id,
      durationHours: duration.hours ?? WINDOW_HOURS,
    });

    await this.repo.recordCode({
      orderId,
      compartmentId: compartment.id,
      purpose,
      codeEnc: encryptCode(netcode.code),
      codeLast2: codeLast2(netcode.code),
      validFrom: netcode.validFrom,
      validUntil: netcode.validUntil,
      netcodeRef: netcode.ref,
      durationId: duration.id,
      isStub: netcode.stub,
    });

    await this.repo.logEvent({
      compartmentId: compartment.id,
      siteId: compartment.site_id,
      orderId,
      event: "code_issued",
      detail: `${purpose}, ends ${codeLast2(netcode.code)}, ${netcode.stub ? "STUB — no credit" : "1 credit"}`,
    });

    return {
      code: netcode.code,
      validFrom: netcode.validFrom,
      validUntil: netcode.validUntil,
      stub: netcode.stub,
    };
  }

  /**
   * Which duration to ask for.
   *
   * The API does not take a number of hours — it takes an id from a catalogue
   * specific to the lock, and each entry carries a `restricted_start_time` rule
   * enforced at generation. The id chosen at install is stored on the
   * compartment; this only consults the catalogue when that is missing.
   *
   * **Multi-use is not a preference, it is the mechanism.** In NetCode Public
   * the same code locks and unlocks, so she needs one code that locks the door
   * on the way in and — on the return leg — opens the door the driver locked.
   * Codelocks confirmed on 14 Dec that multi-use durations exist for this
   * model. If a lock's catalogue somehow has none, that is worth failing
   * loudly over rather than quietly issuing a code that works once and strands
   * her at a locked door.
   */
  private async pickDuration(compartment: CompartmentRow): Promise<Duration> {
    const catalogue = await getDurations(
      compartment.dev_access_right_uuid ?? `stub:${compartment.id}`,
    );

    if (compartment.duration_id) {
      const chosen = catalogue.find(d => d.id === compartment.duration_id);
      if (chosen) return chosen;
      // Fall through rather than fail: a duration retired by Codelocks should
      // degrade to the best remaining option, not take the bank offline.
    }

    // The API publishes no multi-use boolean -- only `mode.sub_mode` -- so
    // this excludes the durations that NAME single use rather than requiring
    // each one to prove it is multi-use. That direction is deliberate: the
    // old code demanded proof, and against the real response shape no
    // duration can supply it, so every locker booking in every building would
    // have failed with "no multi-use duration" the hour the key went live.
    // Excluding the named exceptions degrades to issuing a code; requiring
    // proof degrades to issuing nothing.
    const usable = catalogue.filter(d => d.multiUse && d.hours != null);
    if (!usable.length) {
      throw new CodelocksError(
        `No usable duration in the catalogue for ${compartment.label}`,
        null, 409, "no_usable_duration",
      );
    }

    const now = new Date();

    // Judged on hours REMAINING from this moment, not nominal length. A
    // 7-day StartOfDay duration asked for at 23:00 is a 6-day-1-hour window,
    // and ranking it as seven days is how a code gets described to a customer
    // as lasting longer than the lock will honour it.
    const covering = usable
      .filter(d => usableHours(now, d) >= WINDOW_HOURS)
      .sort((a, b) => usableHours(now, a) - usableHours(now, b));
    if (covering.length) return covering[0];

    return usable.sort((a, b) => usableHours(now, b) - usableHours(now, a))[0];
  }

  // ── Resend — free, and the only safe way to re-show a code ────────────────

  /**
   * The stored code for a leg. Spends nothing and calls nothing.
   *
   * Returns null when the row is missing or cannot be decrypted (a rotated
   * LOCKER_CODE_SECRET, say). Callers must treat null as "offer to reissue",
   * never as "regenerate silently".
   */
  async storedCode(orderId: string, purpose: "dropoff" | "pickup"): Promise<{
    code: string | null; last2: string | null; compartmentLabel: string | null;
    validFrom: Date; validUntil: Date; stub: boolean;
  } | null> {
    const row = await this.repo.findCode(orderId, purpose);
    if (!row) return null;
    const compartment = await this.repo.findCompartment(row.compartment_id);
    return {
      code: decryptCode(row.code_enc),
      last2: row.code_last2,
      compartmentLabel: compartment?.label ?? null,
      validFrom: new Date(row.valid_from),
      validUntil: new Date(row.valid_until),
      stub: row.is_stub,
    };
  }

  /** The code she needs right now: the return code if there is one, else drop-off. */
  async currentCode(orderId: string) {
    return (await this.storedCode(orderId, "pickup"))
        ?? (await this.storedCode(orderId, "dropoff"));
  }

  logResend(orderId: string, actor: string, purpose: string) {
    return this.repo.logEvent({
      orderId, event: "code_resent", actor,
      detail: `${purpose} code resent from storage — no credit spent`,
    });
  }

  // ── The driver's board ────────────────────────────────────────────────────

  /**
   * Everything at a site that needs a human: doors with their state, and the
   * open locker orders attached to them.
   *
   * Deliberately includes the customer's first name and phone. The driver
   * standing at a bank with a bag that will not fit needs to be able to ring
   * her, and withholding that makes the product worse without making anyone
   * safer — the board is behind admin auth.
   */
  async runBoard(siteId: string) {
    const [doors, orders] = await Promise.all([
      this.repo.listCompartments(siteId),
      this.repo.openOrdersForSite(siteId),
    ]);

    const byCompartment = new Map(orders.map(o => [o.locker_compartment_id, o]));
    return {
      doors: doors.map(d => ({
        id: d.id,
        label: d.label,
        kind: d.kind,
        state: d.state,
        installed: !!d.dev_access_right_uuid || !isConfigured(),
        hasRandomId: !!d.random_id,
        order: byCompartment.get(d.id) ?? null,
      })),
      // An order in the middle of its cycle holds no door at all — the laundry
      // is at the shop. These are the ones awaiting a return drop.
      awaitingReturn: orders.filter(o => !o.locker_compartment_id),
    };
  }

  // ── Nightly reconciliation ────────────────────────────────

  /**
   * What a human should go and look at.
   *
   * Reads our own tables only. The Codelocks API terms forbid automated or
   * scheduled requests and this is called from a cron, so the locks are not
   * consulted and neither is the credit balance — the balance warning is
   * raised from the booking path instead, where a person started the request.
   *
   * Returns the findings rather than acting on them. Freeing a door that a
   * customer has in fact filled would be worse than leaving it stuck, so
   * nothing here writes state; it tells someone, and they decide.
   */
  async reconcile(): Promise<{
    stale: Array<{
      compartment: string;
      building: string;
      city: string;
      state: string;
      hoursStuck: number;
      orderId: string | null;
    }>;
    orphaned: Array<{ compartment: string; state: string }>;
    expired: Array<{ orderId: string; purpose: string; expiredAt: string }>;
    checkedAt: string;
  }> {
    const [staleRows, orphanRows] = await Promise.all([
      this.repo.staleCompartments(STALE_AFTER_HOURS),
      this.repo.orphanedCompartments(),
    ]);

    const now = Date.now();
    const stale = staleRows.map(r => ({
      compartment: r.label,
      building: r.site?.building ?? "—",
      city: r.site?.city ?? "—",
      state: r.state,
      hoursStuck: Math.floor((now - new Date(r.updated_at).getTime()) / 3600_000),
      orderId: r.order_id,
    }));

    // Only the stuck doors are worth chasing codes for; a door that changed
    // hands today is mid-cycle and its code expiring is normal.
    const orderIds = staleRows.map(r => r.order_id).filter((x): x is string => !!x);
    const expiredRows = await this.repo.expiredCodesForOrders(orderIds);

    return {
      stale,
      orphaned: orphanRows.map(r => ({ compartment: r.label, state: r.state })),
      expired: expiredRows.map(r => ({
        orderId: r.order_id,
        purpose: r.purpose,
        expiredAt: r.valid_until,
      })),
      checkedAt: new Date().toISOString(),
    };
  }

  /**
   * Whether the owner should be told the credit balance is running down, and
   * record that we told them.
   *
   * Called only from paths a person started. Returns false when the balance
   * is healthy, unreadable, or we already warned recently — a warning on
   * every booking would be noise, and noise gets muted.
   */
  async shouldWarnLowCredit(balance: number | null): Promise<boolean> {
    if (balance === null || balance > LOW_CREDIT_THRESHOLD) return false;
    const since = new Date(Date.now() - LOW_CREDIT_QUIET_HOURS * 3600_000).toISOString();
    const already = await this.repo.countEventsSince("low_credit_warning", since);
    if (already > 0) return false;
    await this.repo.logEvent({
      event: "low_credit_warning",
      actor: "system",
      detail: `balance ${balance}`,
    });
    return true;
  }
}
