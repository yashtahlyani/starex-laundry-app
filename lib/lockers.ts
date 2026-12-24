/**
 * Helpers for orders booked at a Starex locker bank.
 *
 * WHERE THE BUILDINGS THEMSELVES LIVE
 *
 * Not here, as of 15 Dec 2026. They are rows in `locker_sites`, with their
 * doors in `locker_compartments` (supabase/2026-12-15-locker-banks.sql),
 * reached through lib/services/locker.service.ts.
 *
 * The hardcoded array this file used to carry could say which buildings
 * existed but never which doors were free -- and "which locker is free" is the
 * entire question a resident standing in a lobby is asking. A constant also
 * meant a deploy to switch a building on. Both are now database rows.
 *
 * What stayed here is the part that is still about an *order* rather than a
 * site: composing the note and the pickup address, and answering "was this
 * booked at a locker?" at weigh-in.
 *
 * WHY THIS EXISTS
 *
 * The building deck promises residents "no minimum order for locker orders —
 * even one shirt is fine", and tells them to book at
 * starexlaundrydryclean.ca. The site does not have a $40 minimum as a
 * warning: it is a hard price floor in lib/pricing.ts (applyMinimum), so a
 * resident who dropped one shirt in the locker and booked on the site would
 * have been billed $40 for a $4.99 shirt. Not blocked and told why --
 * silently charged eight times the price, in a building whose manager
 * personally approved the locker.
 *
 * So locker orders have to be distinguishable from ordinary ones. That is all
 * this file does: it says which buildings have a bank, and gives every other
 * part of the system one way to ask "is this a locker order?".
 *
 * ADDING A BUILDING
 *
 * Insert a row in `locker_sites` with `active = false`, insert its doors in
 * `locker_compartments`, fit and initialise the locks (recording
 * dev_access_right_uuid, time_code and random_id against each door -- see
 * section 5 of LOCKER-PROGRAM-PLAN.md), then set `active = true`. The site
 * appears on /lockers and in the homepage entry with no deploy.
 *
 * The resident-facing link printed on the sign is
 *
 *     https://starexlaundrydryclean.ca/l/<slug>
 *
 * and `/book?locker=<slug>` still works as the older alias, because it is in
 * the building deck and may already be printed.
 *
 * ON GUESSING A SLUG
 *
 * The slug is semi-public by design -- it is printed on a sign in a lobby.
 * Someone who guesses one gets an order whose pickup address is a building
 * they do not live in, and whose laundry is expected in a locker they cannot
 * open, so there is nothing to gain. The minimum is waived for the locker,
 * not for the person. Do not reuse slugs for anything that needs secrecy.
 *
 * CAPACITY, WHICH THE DECK DOES NOT STATE
 *
 * Corrected 15 Dec 2026. This file used to say a bank sustains roughly
 * `compartments / 2` orders a day, on the reasoning that a door is occupied
 * for the whole drop-off-through-collection cycle. That is not how it works:
 * the driver opens with the Sub-Master, takes the bag, and the door goes
 * STRAIGHT back to the pool -- the laundry spends the next 24-48h at the shop
 * holding no door at all, and the return leg claims whichever door is free
 * then, usually a different one.
 *
 * So a door is busy only while laundry is physically inside it, and the real
 * ceiling is drop-offs BETWEEN COLLECTION RUNS rather than per day: about one
 * order per door per visit. A second visit a day doubles a building's capacity
 * without buying a lock. Recorded here because it is the number that decides
 * whether a building is served or oversold, and because the previous figure
 * would have had us quoting a 12-door bank where 6 will do.
 */

/** An unknown slug is not an error: it is simply not a locker booking. */
export type LockerSite = {
  /** The ?locker= value. Lowercase, hyphenated, short enough to print. */
  slug: string;
  /** Shown to the resident so they can see they picked the right building. */
  building: string;
  /** Where the driver actually goes. The resident never types this. */
  address: string;
  /** Doors in the bank. See the capacity note above. */
  compartments: number;
  /** Lets a building be switched off without deleting its history. */
  active: boolean;
};

/**
 * The shape the booking form needs: enough to show the resident which building
 * she is booking, and to compose an address a van can drive to. Fetched from
 * /api/lockers/<slug>, which reads `locker_sites`.
 */
export type LockerSiteSummary = Pick<LockerSite, "slug" | "building" | "address">;

/**
 * Marks a locker order in the order's notes.
 *
 * Notes are already how this codebase carries order context that changes the
 * price -- the dry-clean combo travels the same way, for the same reason:
 * the admin has no other way to know this order is priced differently.
 *
 * It is deliberately ugly. Staff edit notes, and quietly deleting this
 * marker would put the $40 floor back on a resident who was promised none,
 * so it needs to look like something you do not casually remove.
 *
 * BEING RETIRED. `orders.locker_site_id` is now set on every locker booking
 * and is the source of truth a human cannot edit away. This marker stays only
 * so that orders placed before 15 Dec 2026 still read correctly at weigh-in;
 * once none are open, `isLockerOrder` and this constant can both go.
 */
export const LOCKER_NOTE_MARKER = "[LOCKER]";

/**
 * The note that travels with the order, read by staff and by the drawer.
 *
 * WHY waiveMinimum IS A PARAMETER AND NOT ASSUMED
 *
 * `waive_minimum` is a column on the bank, not a property of lockers. The
 * owner has agreed to drop the floor in the residential lobbies; the mall and
 * shop-front hosts are still being negotiated (24 Dec 2026) and a bank there
 * may keep it.
 *
 * The marker is the *only* thing that makes the weigh-in drawer drop the
 * floor, so it is written only where the floor is actually meant to be
 * dropped. A bank that keeps its minimum gets a note that names the bank in
 * words and no marker -- which reads as a locker order to a human and prices
 * as an ordinary one, which is correct. It is not a loss of information
 * either way: `orders.locker_site_id` is set server-side on every locker
 * booking and is the thing a human cannot edit away.
 *
 * No dollar figure is written here on purpose. A second hand-typed copy of
 * the minimum is how this site has gone stale before, and this file is a leaf
 * module that deliberately imports nothing.
 */
export function lockerNote(
  site: LockerSiteSummary,
  suite: string,
  opts: { waiveMinimum?: boolean } = {},
): string {
  const unit = suite.trim();
  const where = `${site.building}${unit ? `, Suite ${unit}` : ""} \u2014 locker bank in the lobby.`;
  return opts.waiveMinimum === false
    ? `Locker drop-off \u2014 ${where} The usual minimum order still applies at this bank.`
    : `${LOCKER_NOTE_MARKER} ${where} No minimum order on locker bookings.`;
}

/**
 * Whether an order was booked at a locker. Used at weigh-in, where the $40
 * floor would otherwise be applied to the price staff actually charge.
 *
 * Reads the notes marker, so it only answers for orders that carry one. New
 * code should prefer `orders.locker_site_id is not null`; see above.
 */
export function isLockerOrder(notes: string | null | undefined): boolean {
  return (notes ?? "").includes(LOCKER_NOTE_MARKER);
}

// ── Opening hours ───────────────────────────────────────────────────────────
//
// Added 24 Dec 2026. The owner's first concrete example was a mall that locks
// its doors at 8pm, and that single fact decides whether this feature helps
// someone or wastes their evening. A resident who drives over at 9pm because
// the page implied a 24-hour service, and finds the shutter down with her
// laundry still in the boot, has had the worst experience this product can
// produce -- and it costs one line on a page to prevent.

/** Where every bank is. Hours are stored and read as local time here. */
export const LOCKER_TIME_ZONE = "America/Toronto";

/** The hours fields as they come off `locker_sites`. */
export type LockerHours = {
  open_24h: boolean;
  /** "HH:MM" or "HH:MM:SS" local time, or null when unknown. */
  access_opens: string | null;
  access_closes: string | null;
  hours_note: string | null;
};

/** Minutes past local midnight, or null if the value is not a usable time. */
function minutesOfDay(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

/** "19:00" -> "7:00 pm". Lowercase am/pm, because the rest of the site is. */
export function formatClock(hhmm: string | null | undefined): string | null {
  const total = minutesOfDay(hhmm);
  if (total === null) return null;
  const h24 = Math.floor(total / 60);
  const min = total % 60;
  const suffix = h24 < 12 ? "am" : "pm";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, "0")} ${suffix}`;
}

/**
 * The one line a resident reads under a building name.
 *
 * Returns null when we genuinely do not know, and the caller then prints
 * nothing. It never guesses and never falls back to "24 hours": the failure
 * mode of a wrong guess runs one way only.
 */
export function describeLockerHours(site: LockerHours): string | null {
  if (site.open_24h) return "Open 24 hours";
  const from = formatClock(site.access_opens);
  const to = formatClock(site.access_closes);
  if (from && to) return `${from} \u2013 ${to}`;
  return site.hours_note?.trim() || null;
}

/**
 * Local time at the banks, as minutes past midnight, whatever the server
 * thinks the time is.
 *
 * Vercel runs in UTC. A naive `new Date().getHours()` would tell a resident
 * in Brampton that her lobby shuts at 3pm, which is exactly the class of bug
 * this whole block exists to avoid -- so the time zone is explicit and the
 * formatter does the arithmetic.
 */
export function minutesNowAtLockers(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LOCKER_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const h = Number(parts.find(p => p.type === "hour")?.value ?? "0");
  const m = Number(parts.find(p => p.type === "minute")?.value ?? "0");
  return h * 60 + m;
}

/**
 * Is the bank reachable right now?
 *
 *   true  -> open
 *   false -> shut
 *   null  -> we do not know, so say nothing rather than something wrong
 *
 * Handles a window that crosses midnight (a lobby open 6am-1am), which is
 * why this is a comparison on two branches and not a single `>= && <=`.
 */
export function isLockerOpenNow(site: LockerHours, now: Date = new Date()): boolean | null {
  if (site.open_24h) return true;
  const opens = minutesOfDay(site.access_opens);
  const closes = minutesOfDay(site.access_closes);
  if (opens === null || closes === null) return null;

  const mins = minutesNowAtLockers(now);
  return opens < closes
    ? mins >= opens && mins < closes          // ordinary daytime window
    : mins >= opens || mins < closes;         // wraps past midnight
}

// ── Which door she gets ─────────────────────────────────────────────────────

/**
 * Above this many estimated pounds the order takes the tall bay.
 *
 * The owner's number, 24 Dec 2026: "if the weight is above min, let's say
 * more 20lbs ... assign him the upper bigger locker or cabinet." Twenty
 * pounds of wash & fold is two full bags, which is not going into a cubby.
 */
export const BULKY_WEIGHT_LBS = 20;

export type CompartmentPreference = {
  /** Which bay to try first. The allocator still accepts the other if full. */
  kind: "hanging" | "bag";
  /** Why, in words, for the staff board and the tests. Never shown raw. */
  reason: string;
};

/**
 * Pick the bay an order should be offered first.
 *
 * `hanging` is the tall cabinet -- the "upper bigger locker" in the owner's
 * words -- and `bag` is a cubby. The allocator in LockerService falls back to
 * the other kind when the preferred one is full, so this is a preference and
 * never a refusal: a resident with one shirt is better served by a tall bay
 * than by being told the bank is full.
 *
 * Escalates to the tall bay on any one signal, rather than requiring several.
 * The two mistakes are not symmetrical -- a duvet in front of a cubby door is
 * a failed drop-off and a phone call, while a shirt in a tall bay costs
 * nothing but a little space.
 */
export function preferredCompartment(opts: {
  /** "small" | "medium" | "large" from the booking form. */
  size?: string | null;
  /** Estimated pounds, when the customer used the weight picker. */
  weightLbs?: number | null;
  /** Anything in the basket that needs the tall bay — see isBulkyItem. */
  hasBulkyItem?: boolean;
  /** Dry cleaning comes back on hangers and must not be folded into a cubby. */
  serviceId?: string | null;
}): CompartmentPreference {
  if (opts.hasBulkyItem) {
    return { kind: "hanging", reason: "a bulky item (bedding, rug or heavy coat) is in the basket" };
  }
  if ((opts.weightLbs ?? 0) >= BULKY_WEIGHT_LBS) {
    return { kind: "hanging", reason: `estimated at ${opts.weightLbs} lb, over the ${BULKY_WEIGHT_LBS} lb line` };
  }
  if (opts.size === "large") {
    return { kind: "hanging", reason: "two or more bags, or bulky items" };
  }
  if (opts.serviceId === "dry-clean" || opts.serviceId === "ironing") {
    return { kind: "hanging", reason: "pressed garments come back on hangers" };
  }
  if (opts.size === "medium") {
    return { kind: "hanging", reason: "about a full bag" };
  }
  return { kind: "bag", reason: "a few items or one small bag" };
}

/** The pickup address recorded for a locker order. */
export function lockerAddress(site: LockerSiteSummary, suite: string): string {
  const unit = suite.trim();
  return `${site.building}, ${site.address}${unit ? ` \u2014 Suite ${unit}` : ""}`;
}
