/**
 * Buildings with a Starex locker bank in the lobby.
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
 * One entry below, then deploy. The resident-facing link is
 *
 *     https://starexlaundrydryclean.ca/book?locker=<slug>
 *
 * which is what goes on the sign and the QR code beside the bank.
 *
 *     {
 *       slug: "peel-court",
 *       building: "Peel Court Condos",
 *       address: "123 Main St, Brampton, ON L6Y 1N7",
 *       compartments: 6,
 *       active: true,
 *     }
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
 * A compartment is occupied for the whole cycle -- drop-off through
 * collection -- so at a 24-48h turnaround a bank of `compartments` doors
 * sustains roughly compartments/2 orders a day for the entire building.
 * Recorded here because it is the number that decides whether a building is
 * served or oversold, and nothing else in the codebase knows it.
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
 * No building has signed yet, so this is empty and the whole locker path is
 * inert: every booking takes the ordinary $40 minimum. Nothing can waive the
 * minimum until a real building is listed here.
 */
export const LOCKER_SITES: LockerSite[] = [];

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
 */
export const LOCKER_NOTE_MARKER = "[LOCKER]";

/** The site for a ?locker= value, or null for anything unrecognised. */
export function findLockerSite(slug: string | null | undefined): LockerSite | null {
  if (!slug) return null;
  const want = slug.trim().toLowerCase();
  return LOCKER_SITES.find(s => s.active && s.slug === want) ?? null;
}

/** The note that travels with the order, read by staff and by the drawer. */
export function lockerNote(site: LockerSite, suite: string): string {
  const unit = suite.trim();
  return `${LOCKER_NOTE_MARKER} ${site.building}${unit ? `, Suite ${unit}` : ""} — locker bank in the lobby. No minimum order on locker bookings.`;
}

/**
 * Whether an order was booked at a locker. Used at weigh-in, where the $40
 * floor would otherwise be applied to the price staff actually charge.
 */
export function isLockerOrder(notes: string | null | undefined): boolean {
  return (notes ?? "").includes(LOCKER_NOTE_MARKER);
}

/** The pickup address recorded for a locker order. */
export function lockerAddress(site: LockerSite, suite: string): string {
  const unit = suite.trim();
  return `${site.building}, ${site.address}${unit ? ` — Suite ${unit}` : ""}`;
}

// Build-time guards. A duplicate or malformed slug would send a resident's
// laundry to the wrong building, which is not a thing to find out in a lobby.
const seen = new Set<string>();
for (const s of LOCKER_SITES) {
  if (!/^[a-z0-9-]+$/.test(s.slug)) {
    throw new Error(`Locker slug "${s.slug}" must be lowercase letters, numbers and hyphens.`);
  }
  if (seen.has(s.slug)) throw new Error(`Two locker sites share the slug "${s.slug}".`);
  seen.add(s.slug);
  if (s.compartments < 1) throw new Error(`Locker site "${s.slug}" has no compartments.`);
  if (s.address.trim().length < 8) throw new Error(`Locker site "${s.slug}" needs a full street address.`);
}
