import {
  SERVICE_AREA, MINIMUM_ORDER, DRY_CLEAN_COMBO, PLANS, MEMBERSHIP,
  PHONE, EXPRESS_SURCHARGE_RATE, EXPRESS_NOTE, PICKUP_WINDOWS,
  itemKey, lookupCatalogItem,
} from "./pricing";
import { SITE_ORIGIN } from "./site";

/**
 * The sixteen questions the owner wrote, in one place.
 *
 * Six of them appear on the homepage, just before the booking call to action
 * (his choice, 2026-11-21 — the questions that stop someone booking, answered
 * at the moment they decide). All sixteen appear on /faq. One list, so the
 * homepage and the FAQ page can never drift into saying different things.
 *
 * Stains and colour transfer were added on his instruction, WhatsApp
 * 13 Dec 2026. He sent them written out; the wording below is his, with the
 * em dashes and the hand-typed "$40" and phone number replaced, because
 * PLAIN_TEXT rejects the first and this file does not keep a second copy of
 * a number that can go stale.
 *
 * Two constraints came with the original set and still hold.
 *
 * The SEO lead asked for no special characters: em dashes, en dashes and
 * curly quotes survive the page fine but get mangled in rich results, in the
 * Business Profile and anywhere the text is pasted onward. PLAIN_TEXT below
 * enforces that at build time rather than trusting anyone to remember.
 *
 * Every price, city and phone number is read from the price list rather than
 * typed, for the reason this codebase keeps relearning: a second hand-written
 * copy of a number goes stale and starts lying to customers.
 */

const rate = (id: string) => PLANS.find(p => p.id === id)?.price ?? 0;
const price = (tab: string, name: string) =>
  lookupCatalogItem(itemKey(tab, name))?.item.price ?? 0;
const money = (n: number) => `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}`;

/**
 * Flattens the dashes and curly quotes out of a value borrowed from
 * somewhere else.
 *
 * The pickup window labels and EXPRESS_NOTE are written for the booking form,
 * where an en dash in "8:00 AM - 11:00 AM" is the typographically correct
 * thing and nobody wants a hyphen there. Rich results and the Business
 * Profile mangle them, which is what PLAIN_TEXT below exists to prevent.
 *
 * Applied only to values that arrive from elsewhere, never to an answer typed
 * in this file - a hand-typed em dash should still fail the build rather than
 * be quietly cleaned up, because the author is the person who needs telling.
 */
const plain = (t: string) =>
  t
    .replace(/[\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');

export type Faq = { id: string; q: string; a: string };

export const FAQS: Faq[] = [
  {
    id: "pickup-delivery",
    q: "Do you offer laundry pickup and delivery?",
    a: `Yes. Free pickup and delivery across ${SERVICE_AREA} on orders of $${MINIMUM_ORDER.standardCad} or more. Book at ${SITE_ORIGIN.replace("https://", "")} or call ${PHONE}.`,
  },
  {
    id: "wash-fold-price",
    q: "How much is wash and fold?",
    a: `Wash and Fold is ${money(rate("wash-fold"))} per pound. Your clothes are washed, neatly folded and back to you in 24 to 48 hours.`,
  },
  {
    id: "dry-clean-offers",
    q: "What dry cleaning offers do you have?",
    a: `Our Dry Clean Combo is any ${DRY_CLEAN_COMBO.pieceCount} pieces for $${DRY_CLEAN_COMBO.priceCad}, including 1 blanket. Wedding dresses, leather and suede are not included. Shirts start at ${money(price("dry-clean", "Shirt / T-Shirt"))} and pants at ${money(price("dry-clean", "Pant / Skirt / Bottom"))}.`,
  },
  {
    id: "sarees",
    q: "Do you clean sarees and Indian outfits?",
    a: `Yes. Saree dry cleaning starts at ${money(price("dry-clean", "Saree"))}, and we also clean Punjabi suits, kurtas and lehengas. Festive wear is something we do a lot of.`,
  },
  {
    id: "same-day",
    q: "I need something urgently. Can you do same day?",
    a: `Yes. Same Day Dry Cleaning is charged at 50% extra and depends on the day's capacity, so please confirm slot availability before booking, or call ${PHONE} and we will arrange a pickup.`,
  },
  {
    id: "bedding",
    q: "Do you clean blankets, duvets and comforters?",
    a: `Yes, in any size. A blanket also counts as one of the ${DRY_CLEAN_COMBO.pieceCount} pieces in the $${DRY_CLEAN_COMBO.priceCad} combo.`,
  },
  {
    id: "wash-press",
    q: "What is Wash and Press?",
    a: `Wash and Press is ${money(rate("wash-press"))} per pound. Your everyday clothes come back washed and pressed, charged by weight instead of per garment.`,
  },
  {
    id: "minimum",
    q: "Is there a minimum order?",
    a: `Yes. Orders start at $${MINIMUM_ORDER.standardCad} before HST. Pickup and delivery are free at that amount. Car and Sofa Detailing has its own $${MINIMUM_ORDER.detailingCad} minimum.`,
  },
  {
    id: "monthly",
    q: "Do you have a monthly plan?",
    a: `Yes. The ${MEMBERSHIP.name} is $${MEMBERSHIP.monthlyPriceCad} a month and covers up to ${MEMBERSHIP.includedLbs} lbs, with anything beyond that at $${MEMBERSHIP.overagePerLbCad.toFixed(2)} per pound.`,
  },
  {
    id: "home-for-pickup",
    q: "Do I need to be home for pickup?",
    a: "No. Pickup is contactless at your door. You choose your time window when you book, and your bag is sealed, labelled and tracked from the moment it leaves your hands.",
  },
  {
    id: "detailing",
    q: "Do you detail cars and sofas?",
    a: `Yes. Interior detailing, deep clean and shampoo for vehicles and sofas, from $${price("detailing", "Car Detailing (Interior Only)")}, with the final price confirmed on inspection.`,
  },
  {
    id: "insured",
    q: "Are my clothes insured?",
    a: "Yes. Your garments are covered. The full claim policy is in our Terms and Conditions.",
  },
  {
    id: "curtains",
    q: "Do you clean curtains and drapery?",
    a: `Yes. Curtain and drapery cleaning starts at ${money(price("dry-clean", "Curtain / Drapery (per panel)"))} per panel, with free pickup and delivery on orders of $${MINIMUM_ORDER.standardCad} or more.`,
  },
  {
    id: "how-to-book",
    q: "How do I book a pickup?",
    a: `Book online in about a minute, or call ${PHONE}. Choose your service, pick a pickup day and time window, and tell us where to collect from.`,
  },
  {
    id: "stains",
    q: "Do you remove stains?",
    a: `Yes. Stain treatment is free with every dry cleaning order in ${SERVICE_AREA}, assessed on inspection. Wine, grease, ink and coffee stains are treated at no extra charge. Free pickup and delivery on orders of $${MINIMUM_ORDER.standardCad} or more. Book online or call ${PHONE}.`,
  },
  {
    id: "colour-transfer",
    q: "My new clothes got colour transfer in the wash at home. Can a dry cleaner fix it?",
    a: `Often yes, if you act fast. Colour transfer, where dye bleeds from one garment onto another, is common with new kurtas, sarees, shirts and other new garments washed at home. Do not tumble dry the garment, as heat sets the colour permanently. Keep it damp and call Starex in ${SERVICE_AREA} right away: stain and colour transfer treatment is free with every dry cleaning order, assessed on inspection. Free pickup and delivery on orders of $${MINIMUM_ORDER.standardCad} or more, and same day dry cleaning is available at ${EXPRESS_SURCHARGE_RATE * 100}% extra, subject to that day's capacity. Call or WhatsApp ${PHONE}, or book online.`,
  },
];

/**
 * The older categorised questions, which predate the owner's list.
 *
 * They lived inside app/faq/page.tsx until 15 Dec 2026, where they sat
 * outside everything this file exists to enforce: five prices were typed by
 * hand (wash and fold, both minimums, the monthly plan, three detailing
 * rates), and the answers carried em dashes and a curly apostrophe that the
 * SEO lead's rule forbids. Nothing caught either problem, because the guard
 * below only ever saw FAQS.
 *
 * Moving them here puts them under both: every figure is read from the price
 * list, and the plain-text check runs over them at build time.
 *
 * `supersededBy` names a question in FAQS that already answers this one, so
 * it is hidden on the page without being deleted. That used to be done by
 * comparing the question text, which only caught word-for-word repeats: the
 * owner asks "I need something urgently. Can you do same day?" and this list
 * asked "What if I need same-day service?", so the same question appeared
 * twice, in two voices, with two different answers. An id cannot miss that.
 */
export type FaqCategory = { name: string; faqs: Array<Faq & { supersededBy?: string }> };

export const FAQ_CATEGORIES: FaqCategory[] = [
  {
    name: "Getting Started",
    faqs: [
      {
        id: "how-it-works",
        q: "How does Starex work?",
        a: "Schedule a pickup online, leave your laundry bag at your door, and we return it clean, fresh and folded within 24 to 48 hours.",
      },
      {
        id: "service-area",
        q: "What areas do you serve?",
        a: `We currently serve ${SERVICE_AREA}, Ontario. Not sure if you are in our zone? Call or text us at ${PHONE}.`,
      },
      {
        id: "home-for-pickup-alt",
        q: "Do I need to be home for pickup?",
        a: "No. Just leave your bag at your door and our driver will pick it up safely.",
        supersededBy: "home-for-pickup",
      },
      {
        id: "how-to-schedule",
        q: "How do I schedule a pickup?",
        a: "Book online in under 2 minutes. Choose a time window, add your address, and we handle the rest.",
      },
      {
        id: "same-day-alt",
        q: "What if I need same-day service?",
        a: `Yes. Same Day Dry Cleaning returns your garments the same day, charged at ${EXPRESS_SURCHARGE_RATE * 100}% extra on the normal dry cleaning price for those items. ${plain(EXPRESS_NOTE)} For same-day wash and fold, call ${PHONE} and we will tell you if we can fit it in.`,
        supersededBy: "same-day",
      },
    ],
  },
  {
    name: "Pricing & Plans",
    faqs: [
      {
        id: "cost",
        q: "How much does Starex cost?",
        a: `Wash and Fold is ${money(rate("wash-fold"))} per pound. Dry cleaning, ironing and household items are priced per item - see our full price list on the Pricing page. All prices shown are before HST. No hidden fees, ever.`,
      },
      {
        id: "minimum-alt",
        q: "Is there a minimum order?",
        a: `Yes. A $${MINIMUM_ORDER.standardCad} minimum order value applies to Wash and Fold, Same Day Dry Cleaning, Dry Cleaning, Ironing and Household Items. Car and Sofa Detailing has a $${MINIMUM_ORDER.detailingCad} minimum.`,
        supersededBy: "minimum",
      },
      {
        id: "weight-guide",
        q: "I do not know my laundry's weight. How much should I bring?",
        a: 'No scale needed. As a rough guide, a standard 13-gallon trash bag (about 24 by 32 inches), filled and tied at the top, holds roughly a typical Wash and Fold load - you can bring up to 2 bags per order. Prefer to estimate by weight instead? Step on a bathroom scale by yourself, then again while holding the bag, and subtract the difference. Either way, we weigh everything ourselves at pickup and bill the actual weight, so there is no need to get it exact.',
      },
      {
        id: "subscription-plans",
        q: "Do you offer subscription plans?",
        a: `Yes. The ${MEMBERSHIP.name} is $${MEMBERSHIP.monthlyPriceCad} a month: 2+1 pickups per month (up to ${MEMBERSHIP.includedLbs} lbs), free fabric softener, hot wash and bleach, and exclusive discounts for commercial clients.`,
        supersededBy: "monthly",
      },
      {
        id: "hidden-fees",
        q: "Are there any hidden fees?",
        a: "Never. Your price is confirmed before we touch your laundry. What you see is what you pay.",
      },
      {
        id: "detailing-pricing",
        q: "How does car & sofa detailing pricing work?",
        a: `Car detailing (interior only) starts from ${money(price("detailing", "Car Detailing (Interior Only)"))} per vehicle, sofa and couch deep cleaning is ${money(price("detailing", "Sofa / Couch (per seat)"))} per seat, and dining chairs are ${money(price("detailing", "Dining Chair (per seat)"))} per seat. Final pricing is confirmed upon inspection.`,
      },
    ],
  },
  {
    name: "Laundry Care",
    faqs: [
      {
        id: "eco-detergent",
        q: "Do you use eco-friendly detergents?",
        a: "Yes, all our detergents are biodegradable, hypoallergenic and Canadian-certified. We also offer fragrance-free on request.",
      },
      {
        id: "special-instructions",
        q: "What if I have special washing instructions?",
        a: "Add notes during checkout. Our staff read every instruction and follow them to the letter.",
      },
      {
        id: "custom-detergent",
        q: "Can I request a specific detergent or fabric softener?",
        a: "Yes, you can add a custom detergent request in your order notes. We will do our best to accommodate.",
      },
      {
        id: "sorting",
        q: "Do you separate lights and darks?",
        a: "Always. Every load is sorted by colour and fabric type before washing.",
      },
      {
        id: "damage",
        q: "What happens if my item is damaged?",
        a: "We carry full coverage insurance. If we damage anything, we will replace or reimburse it at full value.",
      },
    ],
  },
  {
    name: "Pickup & Delivery",
    faqs: [
      {
        id: "pickup-windows",
        q: "What are your pickup windows?",
        a: `We offer ${plain(PICKUP_WINDOWS.map(w => w.label).join(", "))}, 7 days a week. Car and Sofa Detailing uses half-day appointment windows instead.`,
      },
      {
        id: "tracking",
        q: "How do I track my order?",
        a: "You receive real-time SMS and email updates at every stage: pickup, processing and delivery.",
      },
      {
        id: "missed-delivery",
        q: "What if I miss my delivery?",
        a: "We reattempt delivery the next available time slot at no extra charge.",
      },
      {
        id: "change-address",
        q: "Can I change my delivery address?",
        a: "Yes, contact us at least 2 hours before your scheduled delivery and we will update your address.",
      },
      {
        id: "delivery-fee",
        q: "Is there a delivery fee?",
        a: `Pickup and delivery are free on every order that meets our $${MINIMUM_ORDER.standardCad} minimum order value ($${MINIMUM_ORDER.detailingCad} for Car and Sofa Detailing).`,
      },
    ],
  },
  {
    name: "Safety & Trust",
    faqs: [
      {
        id: "clothes-safe",
        q: "How do I know my clothes are safe?",
        a: "Every bag is tagged and tracked with a unique barcode from pickup to delivery. Your items never mix with another customer's.",
      },
      {
        id: "drivers-checked",
        q: "Are your drivers background-checked?",
        a: "Yes, every driver goes through a thorough background check and is fully insured before their first pickup.",
      },
      {
        id: "privacy",
        q: "What is your privacy policy?",
        a: "We never share your personal data with third parties. Your address and order history are strictly confidential.",
      },
      {
        id: "cancel-subscription",
        q: "How do I cancel my subscription?",
        a: "Cancel anytime from your dashboard, with no penalties and no questions. We process any outstanding orders first.",
      },
    ],
  },
];

/**
 * The six the owner picked for the homepage (2026-11-21), in his order.
 * Chosen by id rather than by slicing the array, so reordering or adding a
 * question here cannot silently change what the homepage shows.
 */
export const HOMEPAGE_FAQ_IDS = [
  "pickup-delivery",
  "wash-fold-price",
  "dry-clean-offers",
  "minimum",
  "same-day",
  "how-to-book",
] as const;

export const HOMEPAGE_FAQS: Faq[] = HOMEPAGE_FAQ_IDS.map(id => {
  const found = FAQS.find(f => f.id === id);
  // A typo in an id would otherwise quietly drop a question off the homepage.
  if (!found) throw new Error(`HOMEPAGE_FAQ_IDS references "${id}", which is not in FAQS.`);
  return found;
});

/**
 * The SEO lead's "no special characters" rule, enforced instead of trusted.
 * Fails the build rather than shipping a mangled dash into a rich result, so
 * the rule outlives whoever remembers it.
 */
const PLAIN_TEXT = /^[\x20-\x7E]*$/;

// Every question on the site, not just the owner's list. The categorised set
// used to live in the page and so was never checked; five hand-typed prices
// and a handful of em dashes got through that way.
const ALL_FAQS: Faq[] = [...FAQS, ...FAQ_CATEGORIES.flatMap(c => c.faqs)];

for (const f of ALL_FAQS) {
  for (const [field, text] of [["question", f.q], ["answer", f.a]] as const) {
    if (!PLAIN_TEXT.test(text)) {
      const bad = [...text].filter(c => !PLAIN_TEXT.test(c)).join(" ");
      throw new Error(
        `FAQ ${field} contains non-plain characters (${bad}): "${text.slice(0, 60)}". ` +
        `Use plain hyphens and straight apostrophes - see the note in lib/faq.ts.`
      );
    }
  }
}

// An id typo in supersededBy would quietly show a question twice, in two
// voices, which is the exact failure moving these here was meant to end.
for (const c of FAQ_CATEGORIES) {
  for (const f of c.faqs) {
    if (f.supersededBy && !FAQS.some(o => o.id === f.supersededBy)) {
      throw new Error(
        `FAQ "${f.id}" is supersededBy "${f.supersededBy}", which is not in FAQS.`
      );
    }
  }
}

// Ids reach the DOM as accordion keys and are worth keeping unique.
const seenIds = new Set<string>();
for (const f of ALL_FAQS) {
  if (seenIds.has(f.id)) throw new Error(`Duplicate FAQ id "${f.id}".`);
  seenIds.add(f.id);
}

/** Every question the FAQ page shows, grouped, with the superseded ones
 *  dropped. The owner's list leads; the older categories follow. */
export const VISIBLE_FAQ_CATEGORIES: FaqCategory[] = [
  { name: "Common Questions", faqs: FAQS },
  ...FAQ_CATEGORIES.map(c => ({ ...c, faqs: c.faqs.filter(f => !f.supersededBy) })),
].filter(c => c.faqs.length > 0);

/** Marked up for search engines and AI assistants. Built from the same list
 *  that renders, so the two can never say different things. */
export const faqJsonLd = (faqs: { q: string; a: string }[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map(f => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
});
