// Starex — pricing config
//
// Prices confirmed by the client (Starex Laundry / Dry Clean flyers, July 2026).
// Item prices marked `from: true` are starting prices ("$X.XX +") — final price
// can vary with size/fabric/condition and is confirmed before work begins.

export const BUSINESS_NAME = "Starex";
export const PHONE = "437-607-7251";
export const PHONE_HREF = "tel:+14376077251";
export const SERVICE_AREA = "Brampton & Mississauga";
export const SITE_URL = "www.starexlaundrydryclean.ca";

// The bookable service types (Step 1 of the booking flow)
export const PLANS = [
  { id: "wash-fold", label: "Wash & Fold",           unit: "per lb",   price: 2.00, turnaround: "24–48 hrs" },
  { id: "express",   label: "Same Day Dry Cleaning", unit: "+50%",     price: null, turnaround: "Same day" },
  // Added 2026-10-10 per client: washed and pressed, priced by weight like
  // Wash & Fold rather than per garment — for people who want everything back
  // ironed without counting items.
  { id: "wash-press", label: "Wash & Press",           unit: "per lb",   price: 5.00, turnaround: "24–48 hrs" },
  { id: "dry-clean", label: "Dry Clean / Premium",   unit: "per item", price: null, turnaround: "24–48 hrs" },
  { id: "ironing",   label: "Ironing & Press",       unit: "per item", price: null, turnaround: "24–48 hrs" },
  { id: "household", label: "Household Items",       unit: "per item", price: null, turnaround: "24–48 hrs" },
  { id: "detailing", label: "Car & Sofa Detailing",  unit: "on inspection", price: null, turnaround: "By appointment" },
] as const;

// Same Day Dry Cleaning prices the dry cleaning list, at a surcharge. It was
// a per-pound rush option on Wash & Fold until 2026-11-19, when the client
// settled it: same-day is sold by the garment at 50% extra, because that is
// what the shop actually does on a rush. Same-day wash & fold is arranged by
// phone when there is capacity, rather than sold as a separate service.
export const EXPRESS_APPLIES_TO = ["dry-clean"] as const;

// Same-day work is charged at this much on top of the normal price for the
// same garments (per client, 2026-11-19: "instead of 3 LB write 50% EXTRA").
// It replaced a flat $3/lb, which was the same 50% over the $2/lb wash and
// fold rate but could only ever express itself per pound — useless for a
// service now sold by the garment.
export const EXPRESS_SURCHARGE_RATE = 0.5;

// Shown wherever Same-Day Express is offered. Capacity genuinely varies day
// to day, so this says so plainly instead of hiding it in terms nobody reads.
export const EXPRESS_NOTE =
  "Same-day work depends on the day's capacity — please confirm slot availability before booking, or call us.";

export const PICKUP_DELIVERY = {
  perLbCad: 2.00,
  minimumLbs: 20,                // 20 lb minimum for a Wash & Fold order
};

// Minimum order value — charged regardless of actual weight/item count/size.
// "5 services" = wash-fold, express, dry-clean, ironing, household.
// "6th service" = Car & Sofa Detailing, which has its own higher minimum
// (a single sofa seat still costs the $199 minimum, not the per-seat rate).
export const MINIMUM_ORDER = {
  standardCad: 40,
  detailingCad: 199,
  note: "Minimum order value applies no matter the weight, item count, or size.",
};

// Ontario HST — shown as "+HST" alongside prices rather than baked into the
// displayed number, since the exact taxable total is confirmed at checkout.
export const HST_RATE = 0.13;
export const HST_LABEL = "+HST";

// The staff-confirmed order price (orders.price) is always the pre-tax
// subtotal — every price shown on the site is "+HST", so what staff weigh
// and confirm is the subtotal, not a tax-inclusive total. This computes the
// actual amount to charge/invoice from that subtotal. Amounts in dollars
// (not cents); rounded to the cent the same way Stripe amounts are.
export function calculateHst(subtotalCad: number) {
  const hst = Math.round(subtotalCad * HST_RATE * 100) / 100;
  const total = Math.round((subtotalCad + hst) * 100) / 100;
  return { subtotal: subtotalCad, hst, total };
}

export const MEMBERSHIP = {
  name: "Starex Monthly Plan",
  monthlyPriceCad: 100,
  includedLbs: 50,
  overagePerLbCad: 2, // additional laundry beyond the plan's included weight
  perks: [
    "No minimum laundry commitment",
    "2+1 pickups per month (up to 50 lbs)",
    "24–48h turnaround on all orders",
    "Free pickup & delivery included",
    "Free fabric softener, hot wash & bleach",
    "Exclusive discounts for commercial clients",
    "Additional laundry beyond 50 lbs billed at $2/lb",
  ],
};

export const DETAILING = {
  carFromCad: 200,       // car detailing (interior only) — starting price
  sofaPerSeatCad: 50,    // sofa/couch deep clean — per seat
  chairPerSeatCad: 25,   // dining chair — per seat
  minimumCad: MINIMUM_ORDER.detailingCad,
  note: "Final pricing upon inspection. $199 minimum order applies.",
};

// Dry-clean combo promo — advertised in the header offer banner and on the
// Pricing / Services pages.
export const DRY_CLEAN_COMBO = {
  tagline: "5 for $50",
  title: "Most Popular",
  priceCad: 50,
  // PIECES, not selections. A 2-piece suit uses two of them. Named
  // pieceCount (was itemCount) because the old name is what led the
  // estimator to count lines and give away a sixth garment free.
  pieceCount: 5,
  description: "Dry clean any 5 regular pieces, including 1 blanket or quilt. A 2-piece suit counts as 2.",
  exclusions: "Excludes wedding dresses, leather, suede, and other high-value items.",
  // Multi-piece garments count per piece, not per set — a 2-piece suit uses
  // 2 of the 5 slots, a 3-piece suit uses 3, etc.
  multiPieceNote: "Multi-piece items (e.g. a 2-piece suit) count as separate pieces toward your 5.",
};

// Every laundry service is priced by weight or per item, so the real total isn't
// known until staff weigh/count the order after pickup. We pre-authorize this
// minimum-charge floor at booking time and capture the real (possibly higher)
// amount from the admin dashboard once the order is weighed in.
// NOTE: currently unused -- booking moved to "pay when it is ready" on
// 2026-11-07, so nothing is pre-authorized at booking any more. If card
// pre-auth is ever wired back up, this must take the locker waiver too
// (lib/lockers.ts): holding $40 against a resident who dropped in one shirt
// is the same bug in a worse place, because it touches their actual card.
export function estimateOrderAmountCents(serviceId: string): number {
  const minimum = serviceId === "detailing" ? MINIMUM_ORDER.detailingCad : MINIMUM_ORDER.standardCad;
  return Math.round(minimum * 100);
}

// `comboExcluded` marks the items DRY_CLEAN_COMBO.exclusions names — wedding
// dresses, leather, and the other high-value pieces — so the booking
// estimator never silently absorbs one into the 5-for-$50 deal and quotes a
// customer $50 for work that actually costs $250.
//
// `bedding` marks blankets, duvets and quilts, because the combo includes at
// most *one* of them among the 5 (see DRY_CLEAN_COMBO.description).
export type CatalogItem = {
  name: string;
  price: number;
  from?: boolean;
  comboExcluded?: boolean;
  bedding?: boolean;
  /**
   * How many garments this line actually is. A "2 Pcs Suit" is two things to
   * clean, not one, and the combo has always been sold as 5 PIECES — but the
   * estimator counted lines, so five selections could be six or seven
   * garments and the shop cleaned them all for $50 (reported 2026-10-23:
   * "we have to dry clean 6 pcs instead of 5"). Defaults to 1.
   */
  pieces?: number;
};
export type CatalogSection = { title: string; items: CatalogItem[] };
/** The Wash & Fold rate as it reads in prose: "2", not "2.00". Used by the
 *  Wash Preferences blurb, which quoted a stale hand-typed figure until
 *  2026-11-23. */
const WASH_FOLD_RATE = String(PLANS.find(p => p.id === "wash-fold")?.price ?? 0);

export type CatalogTab = {
  id: string; label: string; blurb: string; sections: CatalogSection[];
  /** Printed under the tab's prices. Used by Ironing to state the fallback
   *  rate for garments that aren't listed, so a customer with an unusual
   *  item isn't left guessing and staff have something to point at. */
  note?: string;
};

/**
 * The dry cleaning list, lifted out of CATALOG so the ironing tab can be
 * derived from it.
 *
 * Owner, 24 Dec 2026: "ironing is 50% of dry cleaning for all ... if there's
 * anything not in ironing add it using the reference of dry clean." That rule
 * was already printed under the ironing prices as a fallback for unlisted
 * garments; it is now how every ironing price is produced, so the two lists
 * cannot disagree and nothing can be missing from one of them.
 */
const DRY_CLEAN_TAB: CatalogTab = {
    id: "dry-clean",
    label: "Dry Cleaning & Household",
    blurb: "Dry cleaning & premium laundry for suits, dresses, delicates, bedding and household items. Priced per item.",
    sections: [
      {
        title: "Everyday & Formal Wear",
        items: [
          { name: "2 Pcs Suit", price: 29.99, from: true, pieces: 2 },
          { name: "Gents Suit 3 Pcs", price: 34.99, from: true, pieces: 3 },
          { name: "Ladies Suit 3 Pcs", price: 29.99, from: true, pieces: 3 },
          { name: "Shirt / T-Shirt", price: 4.99, from: true },
          { name: "Dress Casual", price: 22.99, from: true },
          { name: "Pant / Skirt / Bottom", price: 6.99, from: true },
          { name: "Sweater", price: 12.99, from: true },
          { name: "Hoodie / Sweatshirt", price: 19.99, from: true },
          { name: "Silk Shirt / Blouse", price: 12.99, from: true },
          { name: "Tie / Hat", price: 5.99, from: true },
          { name: "Vest / Scarf / Stole / Dupatta / Shawl", price: 12.99, from: true },
        ],
      },
      {
        title: "Outerwear & Occasion",
        items: [
          { name: "Coat / Jacket / Blazer", price: 22.99, from: true },
          { name: "Long Coat / Winter Jacket", price: 29.99, from: true },
          { name: "Leather Jacket", price: 99.99, from: true, comboExcluded: true },
          { name: "Gown / Long Dress", price: 29.99, from: true },
          { name: "Jump Suit", price: 29.99, from: true },
          { name: "Dress Formal / Evening", price: 29.99, from: true },
          { name: "Kurta Pyjama", price: 19.99, from: true, pieces: 2 },
          // Added per the owner, WhatsApp 1 Dec 2026: "Gents kurta -
          // 12.99, Ladies kurti - 14.99, in dry cleaning and same day
          // dry cleaning as well".
          //
          // Same-day needs no second entry: the express service prices
          // this very list and adds EXPRESS_SURCHARGE_RATE on top, so
          // these land there automatically at $19.49 and $22.49. A
          // duplicate entry would show the garment twice.
          //
          // Placed directly under Kurta Pyjama on purpose. That line is
          // a two-piece set at $19.99; without a single-kurta line
          // beside it, someone sending one kurta picks it and pays $7
          // over the odds.
          { name: "Gents Kurta", price: 12.99, from: true },
          { name: "Ladies Kurti", price: 14.99, from: true },
          // Out of the combo per the owner, 27 Nov 2026: a single parka is
          // most of the $50 the whole 5-piece deal costs. Raised from $39.99
          // to $49.99 per the owner, WhatsApp 21 Dec 2026 ("make parka
          // jackets category starting from 49.99") -- which also means a
          // parka now costs the same as the entire combo, so the exclusion
          // matters more than it did, not less.
          { name: "Parka / Canada Goose Style Jacket", price: 49.99, from: true, comboExcluded: true },
          { name: "Punjabi Suit 2 Pcs", price: 24.99, from: true, pieces: 2 },
          { name: "Saree", price: 29.99, from: true },
        ],
      },
      // Household used to be a tab of its own. Merged in here on the
      // client's instruction (2026-11-18) so a customer sees one price list
      // for everything cleaned per item, rather than guessing which of two
      // tabs their blanket belongs in.
      //
      // The merge exposed a conflict worth recording: Sleeping Bag was
      // listed at $29.99 under Household and $19.99 here, and rugs appeared
      // in both at the same price. Asked which was right, the client
      // confirmed $29.99 on 2026-11-18, so that is the single figure now.
      // Anyone tempted to "correct" it back to $19.99 later: don't.
      {
        title: "Bedding",
        items: [
          { name: "Pillow", price: 9.99, from: true },
          { name: "Bed Sheet / Table Cloth", price: 9.99, from: true },
          { name: "Bed Spread", price: 29.99, from: true, bedding: true },
          { name: "King / Double Blanket", price: 29.99, from: true, bedding: true },
          { name: "Queen Blanket", price: 22.99, from: true, bedding: true },
          { name: "Single Blanket", price: 17.99, from: true, bedding: true },
          { name: "King Duvet / Comforter / Quilt", price: 39.99, from: true, bedding: true },
          { name: "Queen Duvet / Comforter / Quilt", price: 29.99, from: true, bedding: true },
          { name: "Single Duvet / Comforter / Quilt", price: 22.99, from: true, bedding: true },
          // Out of the combo per the owner, 27 Nov 2026. The combo includes
          // "1 blanket or quilt", and every other duvet here still qualifies
          // — but a feather one is $49.99 on its own, which is the combo
          // price for one piece instead of five. `bedding` stays true: it is
          // still a duvet, it just cannot be the free one.
          { name: "Feather Duvet / Comforter / Blanket", price: 49.99, from: true, bedding: true, comboExcluded: true },
        ],
      },
      {
        title: "Curtains, Drapery & Household",
        items: [
          { name: "Curtain / Drapery (per panel)", price: 19.99, from: true },
          { name: "Sleeping Bag", price: 29.99, from: true, bedding: true },
          { name: "Small Rug", price: 49.99, from: true, comboExcluded: true },
          { name: "Big Rug", price: 99.99, from: true, comboExcluded: true },
          // Raised from $19.99 per the owner, WhatsApp 6 Dec 2026:
          // "please edit the shoe dry cleaning prices to 29.99". Stays
          // out of the combo, as it already was.
          { name: "Shoes", price: 29.99, from: true, comboExcluded: true },
        ],
      },
      {
        title: "Special Care",
        items: [
          { name: "Wedding Dress", price: 249.99, from: true, comboExcluded: true },
          // Lowered from $149.99 per the owner, WhatsApp 21 Dec 2026
          // ("lehnga starting from 99.99"). `from` is doing real work on this
          // line: a heavy bridal lehenga is still quoted above this on
          // inspection -- $99.99 is the entry price, not the ceiling.
          { name: "Lehenga", price: 99.99, from: true, comboExcluded: true },
          { name: "Carpet", price: 74.99, from: true, comboExcluded: true },
        ],
      },
    ],
  };

// ── Ironing, derived ────────────────────────────────────────────────────────

/** "Ironing is 50% of dry cleaning for all" — the owner, 24 Dec 2026. */
export const IRONING_RATE_OF_DRY_CLEAN = 0.5;

/**
 * Half a dry cleaning price, snapped to the shop's price endings.
 *
 * Every dry cleaning price ends in .99, so half of one always lands on a
 * half-cent — $4.99 becomes $2.495 — and a raw figure like that on a price
 * list looks like a mistake. This snaps DOWN to the next x.49 or x.99, which
 * are the only endings the rest of the list uses.
 *
 * Down, not to-nearest, on purpose. The page tells the customer ironing is
 * half the dry cleaning price; rounding up would make that sentence false by
 * a cent on every line, and a stated rule the prices quietly break is worse
 * than the half cent is worth.
 */
export function ironingPriceFrom(dryCleanPrice: number): number {
  const half = dryCleanPrice * IRONING_RATE_OF_DRY_CLEAN;
  // +0.01 so a value already sitting on x.49/x.99 stays there; the epsilon
  // keeps binary floats from dropping a whole step at exact boundaries.
  const steps = Math.floor((half + 0.01 + 1e-9) / 0.5);
  return Math.max(0.49, round2(steps * 0.5 - 0.01));
}

/**
 * Dry cleaning lines that are not an ironing service.
 *
 * "50% of dry cleaning for all" is a pricing rule, not a promise to press a
 * carpet. Listing a price for one would take a booking we cannot fulfil, and
 * the customer finds out when the order comes back untouched.
 *
 * Leather is here because ironing leather ruins it, and a parka or a duvet is
 * filled, not pressed. Everything else that can meet an iron is in.
 */
export const NOT_IRONABLE: readonly string[] = [
  "Leather Jacket",
  "Parka / Canada Goose Style Jacket",
  "Pillow",
  "Bed Spread",
  "King / Double Blanket",
  "Queen Blanket",
  "Single Blanket",
  "King Duvet / Comforter / Quilt",
  "Queen Duvet / Comforter / Quilt",
  "Single Duvet / Comforter / Quilt",
  "Feather Duvet / Comforter / Blanket",
  "Sleeping Bag",
  "Small Rug",
  "Big Rug",
  "Shoes",
  "Carpet",
];

const NOT_IRONABLE_SET = new Set(NOT_IRONABLE);

/**
 * How the ironing tab is laid out, and which dry cleaning sections feed it.
 *
 * Explicit rather than a straight mirror: dropping the unironable items
 * leaves "Bedding" holding a single bed sheet and "Curtains, Drapery &
 * Household" holding a single curtain, and two one-line sections read as a
 * list that is missing something. They are merged under "Household" instead.
 *
 * `extra` is for garments that have no dry cleaning counterpart at all. Baby
 * clothes and pillow cases are only ever pressed, never dry cleaned, so there
 * is nothing to take half of — the price is the owner's own.
 */
const IRONING_SECTIONS: { title: string; from: string[]; extra?: CatalogItem[] }[] = [
  {
    title: "Everyday & Formal Wear",
    from: ["Everyday & Formal Wear"],
    extra: [{ name: "Baby Clothes / Pillow Case", price: 1.99 }],
  },
  { title: "Outerwear & Occasion", from: ["Outerwear & Occasion"] },
  { title: "Household",            from: ["Bedding", "Curtains, Drapery & Household"] },
  { title: "Special Care",         from: ["Special Care"] },
];

function buildIroningTab(): CatalogTab {
  const sections: CatalogSection[] = [];

  for (const spec of IRONING_SECTIONS) {
    const items: CatalogItem[] = [];

    for (const title of spec.from) {
      const source = DRY_CLEAN_TAB.sections.find(s => s.title === title);
      // A renamed dry cleaning section would silently empty a whole section
      // of the ironing list. checkIroningCatalog() in
      // scripts/check-ironing.mjs asserts every one of these resolves.
      if (!source) continue;

      for (const item of source.items) {
        if (NOT_IRONABLE_SET.has(item.name)) continue;
        items.push({
          name: item.name,
          price: ironingPriceFrom(item.price),
          // "From" carries over: if the dry cleaning price can rise on
          // inspection, so can half of it.
          ...(item.from ? { from: true } : {}),
          // A 2 Pcs Suit is still two garments to press.
          ...(item.pieces ? { pieces: item.pieces } : {}),
          // comboExcluded and bedding deliberately do NOT carry over. The
          // 5-for-$50 combo is dry cleaning only, and nothing in this tab is
          // eligible for it, so the flags would be noise at best and would
          // misfire if the combo were ever offered on ironing.
        });
      }
    }

    if (spec.extra) items.push(...spec.extra);
    if (items.length) sections.push({ title: spec.title, items });
  }

  return {
    id: "ironing",
    label: "Ironing",
    blurb: "Crisp, professional pressing. 24\u201348h turnaround \u00b7 priced per item.",
    // The rule, stated rather than implied. It used to be a footnote about
    // garments that were not listed; now it is how every price above it was
    // worked out, which is both simpler to say and impossible to get wrong.
    note: "Ironing is half the dry cleaning price for the same garment. If something you need pressed isn't listed here, call us \u2014 the same half-price rule applies.",
    sections,
  };
}

const IRONING_TAB: CatalogTab = buildIroningTab();

export const CATALOG: CatalogTab[] = [
  IRONING_TAB,
  {
    id: "wash-prefs",
    label: "Wash Preferences",
    // The rate was typed in here as $2.29 and had drifted from the real
    // Wash & Fold price (the owner spotted it, 2026-11-23). Built from PLANS
    // now, so a price change cannot leave this line behind again.
    blurb: `Customize how your laundry is washed. Added on top of the $${WASH_FOLD_RATE}/lb base rate.`,
    sections: [
      {
        title: "Wash Preferences",
        items: [
          { name: "Fabric Softener / Hot Wash", price: 2.99 },
          { name: "Hand Wash / Separate", price: 4.99 },
          { name: "Pet Hair Removal", price: 7.99 },
          { name: "Extra Care / Delicates", price: 7.99 },
          { name: "Bleach", price: 2.99 },
        ],
      },
      {
        title: "Special Care",
        items: [
          { name: "Folding Only", price: 9.99 },
          { name: "Stain Treatment", price: 9.99 },
        ],
      },
    ],
  },
  DRY_CLEAN_TAB,
  {
    id: "detailing",
    label: "Car & Sofa Detailing",
    blurb: "Deep clean, shampoo & dry-clean detailing for vehicles and upholstery. Final pricing upon inspection.",
    sections: [
      {
        title: "Detailing",
        items: [
          { name: "Car Detailing (Interior Only)", price: 200, from: true },
          { name: "Sofa / Couch (per seat)", price: 50, from: true },
          { name: "Dining Chair (per seat)", price: 25, from: true },
        ],
      },
    ],
  },
];

// Pickup windows. Defined here, not in the booking page, because the FAQ also
// quotes them — and when it kept its own copy it advertised a 7-10 AM window
// that has never been bookable (found 2026-10-25).
export const PICKUP_WINDOWS = [
  { label: "8:00 AM – 11:00 AM", startHour: 8 },
  { label: "11:00 AM – 2:00 PM", startHour: 11 },
  { label: "2:00 PM – 5:00 PM",  startHour: 14 },
  { label: "5:00 PM – 8:00 PM",  startHour: 17 },
] as const;

// Car & Sofa Detailing uses half-day appointment windows instead — a detailer
// visit runs longer than a laundry pickup (per client, 2026-09-06).
export const DETAILING_WINDOWS = [
  { label: "8:00 AM – 1:00 PM", startHour: 8 },
  { label: "1:00 PM – 6:00 PM", startHour: 13 },
] as const;

export const SERVICE_AREA_POSTAL_PREFIXES: string[] = [
  // TODO: fill in the real serviceable postal code prefixes once confirmed.
];

// ---------------------------------------------------------------------------
// Booking estimator
//
// Added 2026-10-13 per client: "the customer wants to see the bill when he
// puts an order for drycleaning and then press the order button, after
// checking the total price (at least estimated)".
//
// This is an ESTIMATE, never a quote. Most catalog prices are `from:` prices
// that vary with size, fabric and condition, and per-pound services aren't
// weighed until pickup — so every surface that shows a number from here also
// has to say it is confirmed before work begins. What it is genuinely good
// for is letting someone see the shape of the bill (and, more importantly,
// the $40 minimum) before they commit, instead of after a van has driven out.
// ---------------------------------------------------------------------------

// Which catalog tabs a given service prices from. Dry cleaning and household
// overlapped heavily — blankets, curtains and rugs could go either way — and
// are now a single merged tab (2026-11-18), so both services read from it.
// Household remains its own bookable service even though it no longer has
// its own price tab: customers do book "Household Items" by name.
export const CATALOG_FOR_SERVICE: Record<string, string[]> = {
  "dry-clean": ["dry-clean"],
  "ironing":   ["ironing"],
  "household": ["dry-clean"],
  // Same Day Dry Cleaning prices the same garments, at a surcharge.
  "express":   ["dry-clean"],
};

export const PER_ITEM_SERVICES = ["dry-clean", "ironing", "household", "express"];
export const PER_LB_SERVICES   = ["wash-fold", "wash-press"];

export function isPerItemService(id: string) { return PER_ITEM_SERVICES.includes(id); }
export function isPerLbService(id: string)   { return PER_LB_SERVICES.includes(id); }

// Keys carry their tab because the same item name can appear in more than
// one tab at different prices — "Curtain / Drapery (per panel)" is $19.99 to
// dry clean and $9.99 to iron — and a selection keyed on the name alone
// would price the wrong one.
export function itemKey(tabId: string, name: string) { return `${tabId}::${name}`; }

export function lookupCatalogItem(key: string): { tabId: string; item: CatalogItem } | null {
  const [tabId, name] = key.split("::");
  const tab = CATALOG.find(t => t.id === tabId);
  const item = tab?.sections.flatMap(s => s.items).find(i => i.name === name);
  return tab && item ? { tabId, item } : null;
}

/**
 * Items that need the tall locker rather than a cubby.
 *
 * Per the owner, 24 Dec 2026: "if the weight is above 20lbs or if he brought
 * a blanket or something, assign him the upper bigger locker or cabinet."
 *
 * Everything with `bedding: true` is already in scope -- blankets, duvets,
 * quilts, sleeping bags -- so only the bulky things that are NOT bedding are
 * named here. Rugs and carpets are rolls; parkas, long coats and leather are
 * the coats that will not shut a small door; gowns, wedding dresses and
 * lehengas are the garments that must not be folded into one.
 *
 * Names, not flags on the items, because this list is a physical fact about
 * a cupboard and reads better in one place than scattered through 90 lines of
 * prices. The cost of names is that a rename silently drops an item, so
 * scripts/check-locker-sizing.mjs asserts every one of these still exists in
 * the catalogue.
 */
export const BULKY_ITEM_NAMES: readonly string[] = [
  "Parka / Canada Goose Style Jacket",
  "Long Coat / Winter Jacket",
  "Leather Jacket",
  "Gown / Long Dress",
  "Wedding Dress",
  "Lehenga",
  "Small Rug",
  "Big Rug",
  "Carpet",
  "Curtain / Drapery (per panel)",
];

const BULKY_NAME_SET = new Set(BULKY_ITEM_NAMES);

/** Whether this line needs the tall bay. Bedding always does. */
export function isBulkyItem(item: CatalogItem): boolean {
  return item.bedding === true || BULKY_NAME_SET.has(item.name);
}

/** Whether anything in a basket needs the tall bay. */
export function selectionHasBulkyItem(selection: ItemSelection): boolean {
  return Object.entries(selection).some(([key, qty]) => {
    if (!qty || qty < 1) return false;
    const found = lookupCatalogItem(key);
    return !!found && isBulkyItem(found.item);
  });
}

/** qty keyed by itemKey(tabId, name) */
export type ItemSelection = Record<string, number>;

export type EstimateLine = {
  key: string;
  name: string;
  unitPrice: number;
  qty: number;
  from: boolean;
  lineTotal: number;
  /** garments per unit of this line — a 2 Pcs Suit is 2 */
  pieces: number;
  /** of `qty`, how many units the 5-for-$50 combo absorbed */
  comboCovered: number;
};

export type Estimate = {
  mode: "items" | "weight" | "inspection";
  lines: EstimateLine[];
  itemCount: number;
  /** present only when the combo applies */
  combo: { price: number; covered: number; slots: number } | null;
  /** what the selection comes to before the minimum order value is applied */
  rawSubtotal: number;
  minimumCad: number;
  /** true when the minimum order value is higher than what was selected */
  minimumApplied: boolean;
  subtotal: number;
  hst: number;
  total: number;
  /** any line is a "from" price, so the real total can be higher */
  hasFromPrices: boolean;
  /** nothing picked yet — callers should show a prompt, not "$0.00" */
  isEmpty: boolean;
  /**
   * With the combo on: what it saves against pricing the same basket item by
   * item. NEGATIVE means the combo costs more — which happens on small
   * baskets, because the flat $50 is above the $40 minimum. The booking flow
   * actively pushes the combo, so it has to be honest when it is the worse
   * deal; null when the combo isn't applied.
   */
  comboSavingCad: number | null;
};

export function buildEstimate(opts: {
  serviceId: string;
  selection?: ItemSelection;
  weightLbs?: number | null;
  isCombo?: boolean;
  /**
   * Drops the minimum order value to zero for this estimate.
   *
   * Only locker bookings pass this (see lib/lockers.ts). A resident who puts
   * one shirt in the lobby bank is charged for one shirt, which is what the
   * building was promised -- without it applyMinimum below would quietly
   * raise a $4.99 shirt to $40.
   *
   * It is an argument rather than a module-level setting because the same
   * build of the site serves both kinds of order, often in the same minute.
   */
  waiveMinimum?: boolean;
}): Estimate {
  const { serviceId, selection = {}, weightLbs = null } = opts;
  // The combo is a discount for giving us time; a same-day order is the
  // opposite of that, so it never applies however it arrives here.
  const isCombo = serviceId === "express" ? false : (opts.isCombo ?? false);

  // A waived minimum is a floor of zero, so every downstream consumer --
  // EstimateBill, formatEstimateNote -- stops mentioning a minimum on its
  // own, because they all key off minimumApplied rather than the constant.
  const minimumCad = opts.waiveMinimum
    ? 0
    : serviceId === "detailing" ? MINIMUM_ORDER.detailingCad : MINIMUM_ORDER.standardCad;
  const base = {
    minimumCad,
    combo: null as Estimate["combo"],
    hasFromPrices: false,
    lines: [] as EstimateLine[],
    itemCount: 0,
  };

  // Car & Sofa Detailing is quoted on inspection — there is nothing honest to
  // compute here, so it returns an empty estimate rather than a fake one.
  if (serviceId === "detailing") {
    return { ...base, mode: "inspection", rawSubtotal: 0, minimumApplied: false,
             subtotal: 0, hst: 0, total: 0, isEmpty: true, comboSavingCad: null };
  }

  if (isPerLbService(serviceId)) {
    const plan = PLANS.find(p => p.id === serviceId);
    const rate = plan?.price ?? 0;
    const lbs = Math.max(0, weightLbs ?? 0);
    const rawSubtotal = round2(lbs * rate);
    const { subtotal, hst, total, minimumApplied } = applyMinimum(rawSubtotal, minimumCad);
    return {
      ...base,
      mode: "weight",
      lines: lbs > 0 ? [{
        key: serviceId, name: `${plan?.label ?? "Laundry"} — ${lbs} lb @ $${rate.toFixed(2)}/lb`,
        unitPrice: rate, qty: lbs, from: false, lineTotal: rawSubtotal, pieces: 1, comboCovered: 0,
      }] : [],
      itemCount: 0,
      rawSubtotal, minimumApplied, subtotal, hst, total,
      isEmpty: lbs <= 0,
      comboSavingCad: null,
    };
  }

  // ---- per-item services -------------------------------------------------
  // Expand the selection into one entry per physical piece, because the combo
  // is counted in pieces: a 2-piece suit uses 2 of the 5 slots, not 1
  // (DRY_CLEAN_COMBO.multiPieceNote).
  type Unit = { key: string; name: string; price: number; from: boolean; excluded: boolean; bedding: boolean; pieces: number };
  const units: Unit[] = [];
  for (const [key, qty] of Object.entries(selection)) {
    const found = lookupCatalogItem(key);
    if (!found || qty <= 0) continue;
    for (let i = 0; i < qty; i++) {
      units.push({
        key,
        name: found.item.name,
        price: found.item.price,
        from: !!found.item.from,
        excluded: !!found.item.comboExcluded,
        bedding: !!found.item.bedding,
        pieces: found.item.pieces ?? 1,
      });
    }
  }

  if (units.length === 0) {
    return { ...base, mode: "items", rawSubtotal: 0, minimumApplied: false,
             subtotal: 0, hst: 0, total: 0, isEmpty: true, comboSavingCad: null };
  }

  // Decide which pieces the combo absorbs. Sorted most expensive first so the
  // deal is applied in the customer's favour — the alternative (cheapest
  // first) would quote a higher total for the same basket.
  const coveredKeys = new Map<string, number>();
  let comboCoveredTotal = 0;   // PIECES absorbed, not lines
  if (isCombo) {
    const eligible = units
      .map((u, i) => ({ u, i }))
      .filter(({ u }) => !u.excluded)
      .sort((a, b) => b.u.price - a.u.price);
    let beddingUsed = 0;
    for (const { u, i } of eligible) {
      const remaining = DRY_CLEAN_COMBO.pieceCount - comboCoveredTotal;
      if (remaining <= 0) break;
      // A 3-piece suit cannot half-ride in two remaining slots — you can't
      // clean two thirds of a suit. It either fits whole or it is billed
      // separately, and `continue` rather than `break` lets a smaller garment
      // later in the list still use the space up.
      if (u.pieces > remaining) continue;
      // "any 5 regular garments/pieces, including 1 blanket or quilt" — so at
      // most one bedding piece can ride inside the combo.
      if (u.bedding && beddingUsed >= 1) continue;
      if (u.bedding) beddingUsed++;
      coveredKeys.set(u.key, (coveredKeys.get(u.key) ?? 0) + 1);
      comboCoveredTotal += u.pieces;
      units[i] = { ...u, price: 0 }; // absorbed; priced by the flat combo fee
    }
  }

  // Collapse back to one display line per catalog item.
  const byKey = new Map<string, EstimateLine>();
  for (const [key, qty] of Object.entries(selection)) {
    const found = lookupCatalogItem(key);
    if (!found || qty <= 0) continue;
    const covered = coveredKeys.get(key) ?? 0;
    const billedQty = qty - covered;
    byKey.set(key, {
      key,
      name: found.item.name,
      unitPrice: found.item.price,
      qty,
      from: !!found.item.from,
      lineTotal: round2(billedQty * found.item.price),
      pieces: found.item.pieces ?? 1,
      comboCovered: covered,
    });
  }
  const lines = [...byKey.values()];

  const itemsTotal = round2(lines.reduce((s, l) => s + l.lineTotal, 0));

  // Same-day work costs 50% on top of the same garments' normal price. Shown
  // as its own line rather than folded into each item, so the customer can
  // see the ordinary price and what the rush added — a quietly inflated unit
  // price is the kind of thing people notice later and resent.
  //
  // The 5-for-$50 combo does not apply: it is a discount for giving us time,
  // which is exactly what a same-day order does not do.
  const expressSurcharge = serviceId === "express"
    ? round2(itemsTotal * EXPRESS_SURCHARGE_RATE)
    : 0;
  if (expressSurcharge > 0) {
    lines.push({
      key: "express-surcharge",
      name: `Same-day service (+${Math.round(EXPRESS_SURCHARGE_RATE * 100)}%)`,
      unitPrice: expressSurcharge,
      qty: 1,
      from: lines.some(l => l.from),
      lineTotal: expressSurcharge,
      pieces: 0,
      comboCovered: 0,
    });
  }

  const rawSubtotal = round2(itemsTotal + expressSurcharge + (isCombo ? DRY_CLEAN_COMBO.priceCad : 0));
  const { subtotal, hst, total, minimumApplied } = applyMinimum(rawSubtotal, minimumCad);

  return {
    mode: "items",
    lines,
    itemCount: units.reduce((n, u) => n + u.pieces, 0),
    combo: isCombo
      ? { price: DRY_CLEAN_COMBO.priceCad, covered: comboCoveredTotal, slots: DRY_CLEAN_COMBO.pieceCount }
      : null,
    rawSubtotal,
    minimumCad,
    minimumApplied,
    subtotal,
    hst,
    total,
    hasFromPrices: lines.some(l => l.from && l.lineTotal > 0),
    isEmpty: false,
    // Priced the same basket without the combo to compare. Safe from
    // recursion: the inner call passes isCombo false, which returns here.
    comboSavingCad: isCombo
      // waiveMinimum has to travel into this call too. Without it the
      // comparison is a no-minimum combo against a $40-floored itemized
      // basket, which would tell a locker customer the combo saves them
      // money when it does not.
      ? round2(buildEstimate({ serviceId, selection, isCombo: false, waiveMinimum: opts.waiveMinimum }).total - total)
      : null,
  };
}

function round2(n: number) { return Math.round(n * 100) / 100; }

// The minimum order value is charged no matter the weight, item count or size
// (MINIMUM_ORDER.note), so it is a floor on the subtotal — not a separate fee
// added on top, and HST is calculated after it is applied.
function applyMinimum(rawSubtotal: number, minimumCad: number) {
  const minimumApplied = rawSubtotal > 0 && rawSubtotal < minimumCad;
  const subtotal = Math.max(rawSubtotal, rawSubtotal > 0 ? minimumCad : 0);
  const { hst, total } = calculateHst(subtotal);
  return { subtotal, hst, total, minimumApplied };
}

/**
 * One-line summary of what the customer was shown, to travel with the order so
 * staff can see what they expected to pay before anything was weighed.
 * Capped so it can't blow the notes field's server-side length limit.
 */
export function formatEstimateNote(est: Estimate, serviceId: string): string | null {
  if (est.isEmpty || est.mode === "inspection") return null;
  const parts: string[] = [];
  if (est.mode === "weight") {
    parts.push(`approx. ${est.lines[0]?.qty ?? 0} lb`);
  } else {
    for (const l of est.lines) parts.push(`${l.qty}x ${l.name}`);
  }
  let body = parts.join(", ");
  if (body.length > 420) body = body.slice(0, 417) + "…";
  const bits = [`Customer's on-site estimate (${serviceId}): ${body}`];
  if (est.combo) bits.push(`${DRY_CLEAN_COMBO.tagline} combo covered ${est.combo.covered} of ${est.combo.slots} PIECES (basket is ${est.itemCount} pieces)`);
  if (est.minimumApplied) bits.push(`selection was $${est.rawSubtotal.toFixed(2)}, raised to the $${est.minimumCad} minimum`);
  bits.push(`est. subtotal $${est.subtotal.toFixed(2)} + HST $${est.hst.toFixed(2)} = $${est.total.toFixed(2)} — ESTIMATE ONLY, confirm on weigh-in`);
  return bits.join(". ");
}
