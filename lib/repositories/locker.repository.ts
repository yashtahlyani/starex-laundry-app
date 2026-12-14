import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Data access for the locker banks. See supabase/2026-12-15-locker-banks.sql.
 *
 * Every method here takes the service-role client, because all of it is
 * reached from server routes. RLS is on and has no permissive policy except
 * public read of *active sites* — the compartment and code tables are not
 * readable with the anon key at all, which matters because a locker_codes row
 * says which door is holding whose laundry.
 */

export type CompartmentKind = "hanging" | "bag";
export type CompartmentState =
  | "free" | "awaiting_dropoff" | "holds_dirty" | "awaiting_pickup" | "out_of_service";

export interface LockerSiteRow {
  id: string;
  slug: string;
  building: string;
  address: string;
  city: string;
  kind: "residential" | "retail";
  waive_minimum: boolean;
  access_note: string | null;
  active: boolean;
}

export interface CompartmentRow {
  id: string;
  site_id: string;
  label: string;
  kind: CompartmentKind;
  state: CompartmentState;
  order_id: string | null;
  dev_access_right_uuid: string | null;
  time_code: string | null;
  random_id: string | null;
  lock_model: string | null;
  duration_id: string | null;
}

export interface LockerCodeRow {
  id: string;
  order_id: string;
  compartment_id: string;
  purpose: "dropoff" | "pickup";
  code_enc: string;
  code_last2: string | null;
  valid_from: string;
  valid_until: string;
  netcode_ref: string | null;
  duration_id: string | null;
  credits_used: number;
  is_stub: boolean;
  created_at: string;
}

/**
 * An in-flight locker order, as the driver's board needs it. Carries the
 * customer's first name and phone on purpose: a driver standing at a bank with
 * a bag that will not fit has to be able to ring her, and the board is behind
 * admin auth.
 */
export interface OpenLockerOrder {
  id: string;
  code: string;
  customer_name: string;
  phone: string;
  service: string;
  status: string;
  price: number | null;
  created_at: string;
  locker_compartment_id: string | null;
}

/** A site plus the live door counts a resident actually wants to see. */
export interface SiteAvailability {
  site: LockerSiteRow;
  free: number;
  total: number;
  freeByKind: Record<CompartmentKind, number>;
}

const SITE_COLS =
  "id, slug, building, address, city, kind, waive_minimum, access_note, active";
const COMPARTMENT_COLS =
  "id, site_id, label, kind, state, order_id, dev_access_right_uuid, time_code, random_id, lock_model, duration_id";

export class LockerRepository {
  constructor(private readonly db: SupabaseClient) {}

  // ── Reads ─────────────────────────────────────────────────────────────────

  async listActiveSites(): Promise<LockerSiteRow[]> {
    const { data, error } = await this.db
      .from("locker_sites")
      .select(SITE_COLS)
      .eq("active", true)
      .order("city")
      .order("building");
    if (error) throw new Error(error.message);
    return (data ?? []) as LockerSiteRow[];
  }

  /**
   * A bank by its slug.
   *
   * `includeInactive` exists only for the staff preview: a bank is built,
   * seeded and walked through before the sign goes on the wall, and until
   * then `active` is false and nothing on the site will show it — which also
   * means nobody can check the thing before customers meet it.
   *
   * Every caller that serves the public leaves it off, so the default is the
   * safe one. The admin check sits in the route, not here.
   */
  async findSiteBySlug(slug: string, opts?: { includeInactive?: boolean }): Promise<LockerSiteRow | null> {
    let q = this.db
      .from("locker_sites")
      .select(SITE_COLS)
      .eq("slug", slug.trim().toLowerCase());
    if (!opts?.includeInactive) q = q.eq("active", true);
    const { data, error } = await q.limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as LockerSiteRow) ?? null;
  }

  /** Every bank, live or not. Staff preview only. */
  async listAllSites(): Promise<LockerSiteRow[]> {
    const { data, error } = await this.db
      .from("locker_sites")
      .select(SITE_COLS)
      .order("city");
    if (error) throw new Error(error.message);
    return (data ?? []) as LockerSiteRow[];
  }

  async findSiteById(id: string): Promise<LockerSiteRow | null> {
    const { data, error } = await this.db
      .from("locker_sites")
      .select(SITE_COLS)
      .eq("id", id)
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as LockerSiteRow) ?? null;
  }

  async findCompartment(id: string): Promise<CompartmentRow | null> {
    const { data, error } = await this.db
      .from("locker_compartments")
      .select(COMPARTMENT_COLS)
      .eq("id", id)
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as CompartmentRow) ?? null;
  }

  async listCompartments(siteId: string): Promise<CompartmentRow[]> {
    const { data, error } = await this.db
      .from("locker_compartments")
      .select(COMPARTMENT_COLS)
      .eq("site_id", siteId)
      .order("label");
    if (error) throw new Error(error.message);
    return (data ?? []) as CompartmentRow[];
  }

  /**
   * Availability for every active site in two queries rather than N+1.
   *
   * Aggregated in JS on purpose: PostgREST has no clean GROUP BY, and the
   * volume this counts is sites × roughly six doors. A stored procedure to
   * count fewer than a hundred rows would be a worse trade than the extra
   * round trip, and this stays readable by whoever picks the feature up.
   */
  async availability(opts?: { includeInactive?: boolean }): Promise<SiteAvailability[]> {
    const sites = opts?.includeInactive
      ? await this.listAllSites()
      : await this.listActiveSites();
    if (!sites.length) return [];

    const { data, error } = await this.db
      .from("locker_compartments")
      .select("site_id, kind, state")
      .in("site_id", sites.map(s => s.id));
    if (error) throw new Error(error.message);

    return sites.map(site => {
      const doors = (data ?? []).filter((c: any) => c.site_id === site.id);
      const freeDoors = doors.filter((c: any) => c.state === "free");
      return {
        site,
        free: freeDoors.length,
        total: doors.length,
        freeByKind: {
          hanging: freeDoors.filter((c: any) => c.kind === "hanging").length,
          bag: freeDoors.filter((c: any) => c.kind === "bag").length,
        },
      };
    });
  }

  // ── Allocation ────────────────────────────────────────────────────────────

  /**
   * Claim one free compartment, race-safely.
   *
   * Two residents pressing the button in the same second must never be handed
   * the same door — one of them would walk up to a locked compartment holding
   * a stranger's laundry.
   *
   * Postgres would do this with `for update skip locked`, but PostgREST cannot
   * express that, and adding a stored procedure for it means a second
   * migration that must stay in step with this file. Instead: a
   * compare-and-swap. The update carries `.eq("state", "free")`, so if another
   * request claimed the row between the read and the write, zero rows come
   * back and we simply try the next candidate. That is race-safe for the same
   * reason SKIP LOCKED is — the database, not this process, decides who wins.
   *
   * `kind` is a preference, not a requirement: a resident with one shirt is
   * better served by a bag cubby than by a refusal, so the caller passes a
   * preference order and we walk it.
   */
  async claimCompartment(opts: {
    siteId: string;
    orderId: string;
    preferKinds: CompartmentKind[];
    /** awaiting_dropoff on the way in, awaiting_pickup on the way back. */
    stateAfter: "awaiting_dropoff" | "awaiting_pickup";
  }): Promise<CompartmentRow | null> {
    for (const kind of opts.preferKinds) {
      const { data: candidates, error } = await this.db
        .from("locker_compartments")
        .select("id")
        .eq("site_id", opts.siteId)
        .eq("kind", kind)
        .eq("state", "free")
        .order("label")
        .limit(10);
      if (error) throw new Error(error.message);

      for (const candidate of candidates ?? []) {
        const { data: claimed, error: claimError } = await this.db
          .from("locker_compartments")
          .update({
            state: opts.stateAfter,
            order_id: opts.orderId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", (candidate as any).id)
          .eq("state", "free")          // ← the compare half of the swap
          .select(COMPARTMENT_COLS);
        if (claimError) throw new Error(claimError.message);
        if (claimed?.length) return claimed[0] as CompartmentRow;
        // Zero rows: someone else got this door. Next candidate.
      }
    }
    return null;
  }

  async setCompartmentState(
    compartmentId: string,
    state: CompartmentState,
    orderId: string | null = null,
  ): Promise<void> {
    const patch: Record<string, unknown> = { state, updated_at: new Date().toISOString() };
    if (state === "free") patch.order_id = null;
    else if (orderId) patch.order_id = orderId;

    const { error } = await this.db
      .from("locker_compartments")
      .update(patch)
      .eq("id", compartmentId);
    if (error) throw new Error(error.message);
  }

  async compartmentForOrder(orderId: string): Promise<CompartmentRow | null> {
    const { data, error } = await this.db
      .from("locker_compartments")
      .select(COMPARTMENT_COLS)
      .eq("order_id", orderId)
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as CompartmentRow) ?? null;
  }

  // ── Codes ─────────────────────────────────────────────────────────────────

  async recordCode(row: {
    orderId: string;
    compartmentId: string;
    purpose: "dropoff" | "pickup";
    codeEnc: string;
    codeLast2: string;
    validFrom: Date;
    validUntil: Date;
    netcodeRef: string | null;
    durationId: string;
    isStub: boolean;
  }): Promise<LockerCodeRow> {
    const { data, error } = await this.db
      .from("locker_codes")
      .insert({
        order_id: row.orderId,
        compartment_id: row.compartmentId,
        purpose: row.purpose,
        code_enc: row.codeEnc,
        code_last2: row.codeLast2,
        valid_from: row.validFrom.toISOString(),
        valid_until: row.validUntil.toISOString(),
        netcode_ref: row.netcodeRef,
        duration_id: row.durationId,
        credits_used: row.isStub ? 0 : 1,
        is_stub: row.isStub,
      })
      .select()
      .single();
    if (error) throw new Error(error.message);
    return data as LockerCodeRow;
  }

  /** The stored code for a leg, newest first. Resend reads this — never the API. */
  async findCode(orderId: string, purpose: "dropoff" | "pickup"): Promise<LockerCodeRow | null> {
    const { data, error } = await this.db
      .from("locker_codes")
      .select()
      .eq("order_id", orderId)
      .eq("purpose", purpose)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    return (data?.[0] as LockerCodeRow) ?? null;
  }

  // ── The driver's board ────────────────────────────────────────────────

  /**
   * Locker orders at a site that are still in flight.
   *
   * "In flight" is anything not delivered or cancelled, because an order whose
   * laundry is at the shop holds no compartment at all and would otherwise
   * vanish from the board between collection and return — which is exactly the
   * window in which the driver needs to see it, so he knows a return drop is
   * owed here.
   */
  async openOrdersForSite(siteId: string): Promise<OpenLockerOrder[]> {
    const { data, error } = await this.db
      .from("orders")
      .select("id, code, customer_name, phone, service, status, price, created_at, locker_compartment_id")
      .eq("locker_site_id", siteId)
      .not("status", "in", "(delivered,cancelled)")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as OpenLockerOrder[];
  }

  // ── Events ────────────────────────────────────────────────────────────────

  /**
   * The lock cannot report anything, so this is the only history there is.
   * Deliberately never throws: losing an audit line must not fail a booking a
   * resident is standing in a lobby waiting for.
   */
  async logEvent(row: {
    compartmentId?: string | null;
    siteId?: string | null;
    orderId?: string | null;
    event: string;
    actor?: string;
    detail?: string;
  }): Promise<void> {
    try {
      await this.db.from("locker_events").insert({
        compartment_id: row.compartmentId ?? null,
        site_id: row.siteId ?? null,
        order_id: row.orderId ?? null,
        event: row.event,
        actor: row.actor ?? "system",
        detail: row.detail ?? null,
      });
    } catch {
      /* audit only */
    }
  }

  // ── Reconciliation ───────────────────────────────────────────────

  /**
   * Doors that have been sitting in a busy state longer than they should.
   *
   * This reads our own tables only — never Codelocks. The Codelocks API terms
   * forbid automated or scheduled requests, and this runs on a timer, so the
   * lock itself is deliberately not consulted. What we can see is our own
   * record of the door, which is enough to tell someone to go and look.
   *
   * `updated_at` is written by claimCompartment and setCompartmentState, so
   * it is the moment the door last changed hands, not the moment the row was
   * created.
   */
  async staleCompartments(olderThanHours: number): Promise<Array<CompartmentRow & {
    updated_at: string;
    site: { slug: string; building: string; city: string } | null;
  }>> {
    const cutoff = new Date(Date.now() - olderThanHours * 3600_000).toISOString();
    const { data, error } = await this.db
      .from("locker_compartments")
      .select(`${COMPARTMENT_COLS}, updated_at, site:locker_sites(slug, building, city)`)
      .in("state", ["awaiting_dropoff", "holds_dirty", "awaiting_pickup"])
      .lt("updated_at", cutoff)
      .order("updated_at");
    if (error) throw new Error(`staleCompartments: ${error.message}`);
    // PostgREST returns an embedded one-to-one as an object, but older
    // versions and some column aliases hand back a single-element array.
    return (data ?? []).map((r: any) => ({
      ...r,
      site: Array.isArray(r.site) ? (r.site[0] ?? null) : (r.site ?? null),
    }));
  }

  /**
   * A door marked busy with nothing attached to it. Should be impossible —
   * every state change that occupies a door also sets order_id — but a
   * cascade from a deleted order sets order_id to null and leaves the state,
   * which would silently retire the door forever.
   */
  async orphanedCompartments(): Promise<CompartmentRow[]> {
    const { data, error } = await this.db
      .from("locker_compartments")
      .select(COMPARTMENT_COLS)
      .in("state", ["awaiting_dropoff", "holds_dirty", "awaiting_pickup"])
      .is("order_id", null);
    if (error) throw new Error(`orphanedCompartments: ${error.message}`);
    return (data ?? []) as CompartmentRow[];
  }

  /**
   * Codes whose window has closed while the door is still waiting on the
   * person they were sent to. The customer can no longer open it, so this is
   * the set of people who need a fresh code or a phone call.
   *
   * Scoped to the orders handed in, rather than every code ever issued: the
   * codes table only grows, and a code that expired on a door which has since
   * been freed is just history, not a problem.
   */
  async expiredCodesForOrders(orderIds: string[]): Promise<Array<{
    order_id: string;
    purpose: "dropoff" | "pickup";
    valid_until: string;
    compartment_id: string;
  }>> {
    if (orderIds.length === 0) return [];
    const nowIso = new Date().toISOString();
    const { data, error } = await this.db
      .from("locker_codes")
      .select("order_id, purpose, valid_until, compartment_id")
      .in("order_id", orderIds)
      .lt("valid_until", nowIso)
      .order("valid_until");
    if (error) throw new Error(`expiredCodesForOrders: ${error.message}`);
    return (data ?? []) as any;
  }

  /** How many times an event has been written since a cutoff — for alarm dedupe. */
  async countEventsSince(event: string, sinceIso: string): Promise<number> {
    const { count, error } = await this.db
      .from("locker_events")
      .select("id", { count: "exact", head: true })
      .eq("event", event)
      .gte("created_at", sinceIso);
    if (error) throw new Error(`countEventsSince: ${error.message}`);
    return count ?? 0;
  }
}
