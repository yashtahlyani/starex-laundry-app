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

/** The note that travels with the order, read by staff and by the drawer. */
export function lockerNote(site: LockerSiteSummary, suite: string): string {
  const unit = suite.trim();
  return `${LOCKER_NOTE_MARKER} ${site.building}${unit ? `, Suite ${unit}` : ""} \u2014 locker bank in the lobby. No minimum order on locker bookings.`;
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

/** The pickup address recorded for a locker order. */
export function lockerAddress(site: LockerSiteSummary, suite: string): string {
  const unit = suite.trim();
  return `${site.building}, ${site.address}${unit ? ` \u2014 Suite ${unit}` : ""}`;
}
