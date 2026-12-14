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
  type Duration, type NetCode,
} from "@/lib/codelocks";
import { encryptCode, decryptCode, codeLast2 } from "@/lib/lockerCrypto";

/**
 * The locker journey, end to end.
 *
 * Two public operations matter and they are deliberately asymmetric:
 *
 *   issueDropoffCode()  — allocates a door and SPENDS A CREDIT. Only ever
 *                         called from a request a person just caused.
 *   resendDropoffCode() — reads the stored code. Spends nothing. This is what
 *                         support and "show me my code again" must use.
 *
 * Getting that distinction wrong is the expensive failure mode in this whole
 * product: the Codelocks API returns the *same digits* for identical
 * parameters, so a resend implemented as a regenerate looks perfect in
 * testing, works correctly for the customer, and silently bills $0.26 every
 * time anyone presses it. There is no symptom until the statement arrives.
 */

/**
 * How long a drop-off code stays live.
 *
 * Generous on purpose. One credit buys an hour or seven days — duration is
 * free — so the only thing a tight window can do is strand a resident who
 * came home later than she meant to. 72 hours covers drop-off, our 24–48h
 * turnaround, and a weekend.
 */
const DROPOFF_WINDOW_HOURS = 72;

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

export class LockerService {
  private readonly repo: LockerRepository;

  constructor(db: SupabaseClient) {
    this.repo = new LockerRepository(db);
  }

  // ── Public directory ──────────────────────────────────────────────────────

  listAvailability(): Promise<SiteAvailability[]> {
    return this.repo.availability();
  }

  findSite(slug: string): Promise<LockerSiteRow | null> {
    return this.repo.findSiteBySlug(slug);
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

  // ── Issuing ───────────────────────────────────────────────────────────────

  /**
   * Allocate a compartment and issue the resident's drop-off code.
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
    // A resident with one shirt is better served by a cubby than a refusal, so
    // the preferred size is tried first and the other is still accepted.
    const preferKinds: CompartmentKind[] = opts.preferKind === "bag"
      ? ["bag", "hanging"]
      : ["hanging", "bag"];

    const compartment = await this.repo.claimCompartment({
      siteId: opts.site.id,
      orderId: opts.orderId,
      preferKinds,
    });
    if (!compartment) throw new LockerFullError(opts.site);

    await this.repo.logEvent({
      compartmentId: compartment.id,
      siteId: opts.site.id,
      orderId: opts.orderId,
      event: "assigned",
      detail: `${compartment.label} (${compartment.kind})`,
    });

    try {
      const issued = await this.issueFor(compartment, opts.orderId, "dropoff");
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

  /**
   * The return leg: the driver has loaded clean laundry and taps "Loaded".
   *
   * In NetCode Public the same code locks and unlocks, so this one code is
   * both the driver's lock-up code and the resident's collection code. That is
   * the second and last credit the order spends.
   */
  async issuePickupCode(opts: { orderId: string }): Promise<IssuedCode> {
    const compartment = await this.repo.compartmentForOrder(opts.orderId);
    if (!compartment) throw new Error("This order has no locker compartment assigned");

    const issued = await this.issueFor(compartment, opts.orderId, "pickup");
    await this.repo.setCompartmentState(compartment.id, "awaiting_pickup", opts.orderId);
    return {
      compartmentLabel: compartment.label,
      compartmentKind: compartment.kind,
      ...issued,
    };
  }

  /** Shared issue path. **Spends a credit.** */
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
        "not_installed", 409,
      );
    }

    const duration = await this.pickDuration(compartment);

    const netcode: NetCode = await issueNetCode({
      accessRightUuid: accessRight ?? `stub:${compartment.id}`,
      start: new Date(),
      durationId: duration.id,
      durationHours: duration.hours ?? DROPOFF_WINDOW_HOURS,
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
      detail: `${purpose}, ends ${codeLast2(netcode.code)}, ${netcode.stub ? "STUB" : "1 credit"}`,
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
   * that is specific to the lock, and each entry carries a
   * `restricted_start_time` rule enforced at generation. The id chosen at
   * install is stored on the compartment; this only goes to the catalogue when
   * that is missing.
   *
   * **Multi-use is not a preference, it is the cost model.** A single-use code
   * cannot lock the compartment and then open it again, which is what makes an
   * order cost two credits instead of three. Codelocks confirmed on 14 Dec
   * that multi-use durations exist for this model; if the catalogue for a
   * given lock somehow has none, that is worth failing loudly over rather than
   * quietly issuing a code that works once and strands the resident on
   * collection.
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

    const multiUse = catalogue.filter(d => d.multiUse);
    if (!multiUse.length) {
      throw new CodelocksError(
        `No multi-use duration available for ${compartment.label} — a single-use code cannot both lock and reopen the door`,
        "no_multi_use_duration", 409,
      );
    }

    // Shortest window that still covers the full cycle; longest available if
    // none reaches it. Duration is free, so err long.
    const longEnough = multiUse
      .filter(d => (d.hours ?? 0) >= DROPOFF_WINDOW_HOURS)
      .sort((a, b) => (a.hours ?? 0) - (b.hours ?? 0));
    if (longEnough.length) return longEnough[0];

    return multiUse.sort((a, b) => (b.hours ?? 0) - (a.hours ?? 0))[0];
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
    code: string | null; last2: string | null;
    validFrom: Date; validUntil: Date; stub: boolean;
  } | null> {
    const row = await this.repo.findCode(orderId, purpose);
    if (!row) return null;
    return {
      code: decryptCode(row.code_enc),
      last2: row.code_last2,
      validFrom: new Date(row.valid_from),
      validUntil: new Date(row.valid_until),
      stub: row.is_stub,
    };
  }
}
