// Customer reviews shown on the site.
//
// Client, 23 Oct: "update our Google reviews to our website to create trust
// and can choose some reviews (word to word) no editing and show our
// customers what people say about Us".
//
// Two rules this file exists to enforce:
//
//  1. NOTHING HERE IS WRITTEN BY US. Every word of a review is the
//     customer's. Google blocks automated reads of a Business Profile, so
//     reviews arrive either from the Places API (below) or by being pasted in
//     verbatim. Inventing a plausible-sounding review would be fabricating a
//     testimonial — illegal under the Competition Act s.74.01 as a false
//     representation, and the fastest way to lose a Business Profile.
//
//  2. The section renders NOTHING until real reviews exist. No placeholders,
//     no "coming soon", no sample quotes that someone later forgets to swap.

export type Review = {
  /** exactly as the reviewer wrote it — never edited, trimmed or tidied */
  text: string;
  /** reviewer's display name as Google shows it */
  author: string;
  rating: number;
  /** e.g. "2 weeks ago" — Google's own wording, from the API path only */
  relativeTime?: string;
  /**
   * The date the review was published, as YYYY-MM-DD.
   *
   * This is what hand-entered reviews carry instead of `relativeTime`. The
   * objection to a typed-in "a month ago" was always that it is true on the
   * day it is typed and a lie a month later, and there was no exact date in a
   * screenshot to compute one from. There is now, so the wording is derived
   * at render time and cannot go stale. `relativeTime` stays for the Places
   * API path, which supplies Google's own phrasing.
   */
  publishedAt?: string;
  /** reviewer's Google profile photo, if the API supplied one */
  photoUrl?: string;
  /** link to the review on Google, so anyone can check it is real */
  url?: string;
};

/** Google's own phrasing, derived from a real date so it cannot drift. */
export function relativeTimeFrom(publishedAt: string, now = new Date()): string | null {
  const then = new Date(`${publishedAt}T12:00:00Z`);
  if (Number.isNaN(then.getTime())) return null;
  const days = Math.floor((now.getTime() - then.getTime()) / 86_400_000);
  if (days < 0) return null;
  if (days < 7) return days <= 1 ? "a few days ago" : `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (days < 30) return weeks === 1 ? "a week ago" : `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (days < 365) return months === 1 ? "a month ago" : `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "a year ago" : `${years} years ago`;
}

/**
 * Reviews pasted in by hand, word for word.
 *
 * Used when there's no Places API key. To add one, copy the review text from
 * the Google Business Profile EXACTLY — including typos, capitalisation and
 * punctuation. Do not fix spelling. Do not shorten. If a review is too long
 * for the layout, leave it long; the layout handles it.
 *
 * No relativeTime is set on these. Google's "a month ago" was true on the day
 * it was read and becomes a lie a month later, and there is no exact date in
 * a screenshot to compute from. A missing date is honest; a drifting one is
 * not. The API path supplies live ones once billing is enabled.
 */
export const MANUAL_REVIEWS: Review[] = [
  // Read from the Business Profile on 25 Dec 2026, when the profile stood at
  // 5.0 from 40 reviews. Character for character: Vaida's "cotten", sonali's
  // unfinished "The service was extremely.", Aman's five stars typed out as
  // emoji, every curly apostrophe. "No editing" means exactly that.
  //
  // Eqbal Ali and AMAN GILL are here at last. The October pass left them out
  // because Google's "... More" link truncated them on screen and half a
  // review is an edited review. Their full text is now available, and Aman's
  // is the most detailed review the business has.
  //
  // NEWEST FIRST, and every one carries the date it was actually published --
  // see the note on `publishedAt` for why that replaced Google's own "a month
  // ago" wording.
  //
  // ONE REVIEW IS DELIBERATELY NOT HERE. The profile's 5-star review from
  // Yash Tahlyani is genuine, but Yash builds and runs this site. Printing the
  // operator's own review among customer testimonials presents it as
  // independent when it is not, which is the one thing this file exists to
  // prevent. It stays on Google, where the name is visible and anyone can
  // judge it for themselves; it does not get quoted here as a customer.
  {
    author: "shruti mehra",
    rating: 5,
    publishedAt: "2026-12-13",
    text: "Excellent service\n\nWe just received our items today and the outcome is very impressive. Thanks to Starex.",
  },
  {
    author: "Rubal Dempsey",
    rating: 5,
    publishedAt: "2026-12-12",
    text: "Amazing dry cleaning service! We booked same day service, our items got picked, cleaned and personally dropped off. This is the best door to door service. Communication was top notch, despite some hiccups. We'll definitely use Starex again for our dry cleaning.",
  },
  {
    author: "sonali lakhi",
    rating: 5,
    publishedAt: "2026-12-03",
    text: "The service was extremely. They even picked up and dropped off the order within one day",
  },
  {
    author: "alizay hasan",
    rating: 5,
    publishedAt: "2026-11-27",
    text: "He was a friendly person he did the best he could, he was really good for his price and he did my stitching for me",
  },
  {
    author: "Deepali Sathe",
    rating: 5,
    publishedAt: "2026-11-26",
    text: "Excellent service and prompt response. They provide high-quality laundry and dry-cleaning services and on time!! Amazed with their attention to detail, and customer service. I will definitely recommend their services !!",
  },
  {
    author: "Ray Seth",
    rating: 5,
    publishedAt: "2026-11-25",
    text: "I love the service that Starex provides! The garments are picked up and delivered back to your place. The garments come back clean and neatly packaged! I have already completed round 2 of garments that went for dry cleaning and I am very satisfied! Would recommend him to anyone seeking for this service!",
  },
  {
    author: "Jxtt",
    rating: 5,
    publishedAt: "2026-11-24",
    text: "Excellent service! I got my blanket dry cleaned here, and they did a fantastic job. The blanket came back very clean and fresh. Very professional service, great quality, and friendly staff. Highly recommended!",
  },
  {
    author: "Vaida Zenkevicius",
    rating: 5,
    publishedAt: "2026-11-20",
    text: "I needed to iron a large load of cotten and linen costume blouses. Online ordering was easy and service was reasonably priced and exceptional! Sushil was beyond considerate and caring of the garments from pick up to drop off at my home. I would highly recommend them.",
  },
  {
    author: "Ilham Ahmed",
    rating: 5,
    publishedAt: "2026-11-15",
    text: "Very good service. Very satisfied with the cleaning of my long coat and it\u2019s very affordable too.",
  },
  {
    author: "Sid Joshi",
    rating: 5,
    publishedAt: "2026-10-31",
    text: "Excellent service. My jackets were picked up from my hotel and returned the next day, clean and fresh after dry cleaning. Reasonable pricing, too. I stayed in the loop about the status of my dry cleaning, which was great. I highly recommend Starex, and Sushil is an absolute, hardworking, committed gem!",
  },
  {
    author: "YOERI STAS",
    rating: 5,
    publishedAt: "2026-10-28",
    text: "Very good Laundry service. The service was very good and fast return. Also a very friendly owner.",
  },
  {
    author: "Kumar Kumar",
    rating: 5,
    publishedAt: "2026-10-25",
    text: "What really sets Starex apart is their incredible after-service care. They didn\u2019t just drop off my clothes and walk away\u2014they followed up to make sure everything was cleaned to my satisfaction and that a tough stain had been completely removed. It is so rare to find a laundry service that genuinely cares about customer satisfaction after the transaction is done. Excellent communication and a top-tier business!",
  },
  {
    author: "Lisa M",
    rating: 5,
    publishedAt: "2026-10-21",
    text: "I saw your ad on Facebook and decided to give you a try.\nI am so very pleased with the service. I was very impressed with the care taken in handling my clothes, and I loved how neatly everything was folded and bagged.\n\nI look forward to using your company again and will be sending my future laundry to you.",
  },
  {
    author: "Eqbal Ali",
    rating: 5,
    publishedAt: "2026-10-12",
    text: "Excellent laundry service with a professional approach to garment care. The team demonstrates good attention to stain removal, fabric protection, washing quality, and finishing. Clothes are handled with care, and the overall service reflects a commitment to cleanliness and quality. A great choice for anyone looking for reliable and professional laundry services. Highly recommended!",
  },
  {
    author: "AMAN GILL",
    rating: 5,
    publishedAt: "2026-10-07",
    text: "Best Dry Cleaner in Brampton! \u2b50\u2b50\u2b50\u2b50\u2b50\n\nI had an absolutely excellent experience with this dry cleaner. The service was professional, fast, and the quality was beyond my expectations. They had my clothes ready in less than 24 hours, which was incredibly convenient, especially when I needed them on short notice.\n\nWhen I received my clothes, they looked and felt like brand new. Everything was cleaned and pressed perfectly, and you can really see the attention to detail in their work.\n\nWhat impressed me the most was their exceptional pickup and delivery service. Everything was handled smoothly, on time, and with great professionalism. It made the entire process extremely easy and hassle-free.\n\nIf you\u2019re looking for a reliable, professional, fast, and high-quality dry cleaner in Brampton, I highly recommend this place. Excellent service from start to finish \u2014 I will definitely be using them again!",
  },
];

/**
 * Google Places API.
 *
 * Setting GOOGLE_PLACES_API_KEY makes the reviews section fill itself from
 * the live Business Profile and stay current, which also removes the
 * hand-maintained rating in lib/site.ts. Without a key the section falls back
 * to MANUAL_REVIEWS above.
 *
 * NOTE, tested 24 Oct 2026 with a live key: rating and userRatingCount come
 * back fine, but `reviews` returns empty with HTTP 200 and no error. That is
 * what you get when the Cloud project has no billing account — review TEXT
 * sits in the "Place Details Enterprise + Atmosphere" SKU, which requires
 * billing enabled (Google's free monthly Maps credit then covers this
 * volume). Rating and count work without it, which is why the badge updates
 * itself today and the reviews section is still waiting.
 *
 * Google's terms require the reviewer's name to be shown with their review
 * and prohibit storing review content long-term, so this is fetched live and
 * only briefly cached, never written to the database.
 */
export const PLACES_TEXT_QUERY = "Starex Laundry Dryclean Brampton Ontario";

/**
 * The Business Profile's Place ID, resolved from the owner's own profile on
 * 24 Oct 2026 and confirmed against it: "Starex - Laundry / Dryclean",
 * 25 Grendon Cres, Brampton ON L6X 5N4, 5.0 from 19 reviews.
 *
 * A Place ID is a public identifier, not a secret — it is safe in the repo,
 * and hardcoding it skips a lookup call on every cold start. The API KEY is
 * not here and must never be: it lives only in GOOGLE_PLACES_API_KEY.
 */
export const GOOGLE_PLACE_ID = "ChIJMRrq8S0VK4gR9LZIyAL8v34";

export const REVIEWS_SECTION = {
  eyebrow: "What Our Customers Say",
  heading: "Reviewed by the people who use us.",
  /** shown under the heading; no claim about the count, which varies */
  blurb: "Every review below is from our Google Business Profile, word for word.",
};
