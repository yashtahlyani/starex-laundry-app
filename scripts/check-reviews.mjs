// Guards on the reviews shown to customers.
//
//   npx tsx scripts/check-reviews.mjs
//
// These exist because a fabricated testimonial is not a style problem. Under
// s.74.01 of the Competition Act it is a false or misleading representation,
// and it is also the fastest way to lose a Google Business Profile -- which
// for this business is where most new customers come from. So the rules that
// lib/reviews.ts states in prose are asserted here in code.

import { MANUAL_REVIEWS, relativeTimeFrom, GOOGLE_PLACE_ID } from "../lib/reviews.ts";
import { GOOGLE_REVIEWS } from "../lib/site.ts";
import { readFileSync } from "node:fs";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const src = readFileSync(new URL("../lib/reviews.ts", import.meta.url), "utf8");

console.log("--- every review is a real person's words ---\n");

check("there are reviews to show",
  MANUAL_REVIEWS.length > 0,
  `${MANUAL_REVIEWS.length} transcribed from the Business Profile`);

check("every review has an author and text",
  MANUAL_REVIEWS.every(r => r.author?.trim() && r.text?.trim()),
  "Google's terms require the reviewer's name to be shown with their review");

check("every review has a real publication date",
  MANUAL_REVIEWS.every(r => /^\d{4}-\d{2}-\d{2}$/.test(r.publishedAt ?? "")),
  "so the 'a month ago' a visitor reads is computed, not frozen");

check("no review is dated in the future",
  MANUAL_REVIEWS.every(r => new Date(`${r.publishedAt}T12:00:00Z`) <= new Date()),
  "a future date would mean somebody typed one in by hand");

check("relative wording is derivable for all of them",
  MANUAL_REVIEWS.every(r => relativeTimeFrom(r.publishedAt) != null),
  MANUAL_REVIEWS.map(r => relativeTimeFrom(r.publishedAt)).join(", "));

check("they are ordered newest first",
  MANUAL_REVIEWS.every((r, i, a) => i === 0 || a[i - 1].publishedAt >= r.publishedAt),
  `${MANUAL_REVIEWS[0].publishedAt} down to ${MANUAL_REVIEWS[MANUAL_REVIEWS.length - 1].publishedAt}`);

// The operator's own 5-star review is genuine and stays on Google, where his
// name is visible. Printing it among customer testimonials would present it
// as independent, which is the one thing this file exists to prevent.
check("nobody who works on this site is quoted as a customer",
  !MANUAL_REVIEWS.some(r => /tahlyani|sushil/i.test(r.author)),
  "the operator's own review is not used as a testimonial");

check("no two reviews are the same text",
  new Set(MANUAL_REVIEWS.map(r => r.text.trim())).size === MANUAL_REVIEWS.length,
  "a duplicated quote is a padded testimonial wall");

// A review that has been tidied is no longer the customer's words. These are
// the specific oddities transcribed on purpose; if a later edit "fixes" them,
// somebody has started editing reviews.
console.log("\n--- transcription is verbatim, typos included ---\n");

const verbatim = [
  ["cotten", "Vaida's spelling of cotton"],
  ["The service was extremely.", "sonali's unfinished sentence"],
];
for (const [fragment, why] of verbatim) {
  check(`kept: ${why}`,
    MANUAL_REVIEWS.some(r => r.text.includes(fragment)),
    `"${fragment}" is still there`);
}

check("the no-editing rule is still written down",
  /No editing|word for word|verbatim/i.test(src) && /Competition Act/i.test(src),
  "the reason is in the file, not only in a commit message");

console.log("\n--- the rating badge never invents a number ---\n");

check("the published rating and count are set",
  GOOGLE_REVIEWS.ratingValue != null && GOOGLE_REVIEWS.reviewCount != null,
  `${GOOGLE_REVIEWS.ratingValue} from ${GOOGLE_REVIEWS.reviewCount} reviews`);

check("the count is at least the number of reviews quoted",
  GOOGLE_REVIEWS.reviewCount >= MANUAL_REVIEWS.length,
  `${GOOGLE_REVIEWS.reviewCount} on the profile, ${MANUAL_REVIEWS.length} quoted here`);

check("the rating is within range",
  GOOGLE_REVIEWS.ratingValue >= 1 && GOOGLE_REVIEWS.ratingValue <= 5,
  `${GOOGLE_REVIEWS.ratingValue} / 5`);

console.log("\n--- asking for a review ---\n");

check("the write-review link is built and points at this business",
  /^https:\/\/search\.google\.com\/local\/writereview\?placeid=/.test(GOOGLE_REVIEWS.writeReviewUrl)
  && GOOGLE_REVIEWS.writeReviewUrl.endsWith(GOOGLE_PLACE_ID),
  GOOGLE_REVIEWS.writeReviewUrl);

const card = readFileSync(new URL("../components/RatingCard.tsx", import.meta.url), "utf8");

check("a rated customer is actually shown it",
  /writeReviewUrl/.test(card) && /Write a Google review/.test(card),
  "the rating card invites a review once a rating is given");

// Review gating -- showing the link only to happy customers -- is prohibited
// by Google's own policy. The invitation must not be inside a branch that
// tests the rating.
const invitation = card.slice(card.indexOf("reviewUrl &&"));
check("the invitation is not conditional on the rating",
  /\{reviewUrl && \(/.test(card) && !/unhappy \?[^]{0,200}reviewUrl/.test(invitation),
  "everyone who rates is asked -- selectively soliciting the happy ones is review gating");

check("an unhappy customer is offered the repair as well",
  /put it right/i.test(card),
  "a low rating leads with the fix, then still offers the review");

console.log("\n--- and not marked up as search-result stars ---\n");

const schema = readFileSync(new URL("../lib/schema.ts", import.meta.url), "utf8");

// Google: "If the entity that's being reviewed controls the reviews about
// itself, their pages that use LocalBusiness or any other type of
// Organization structured data are ineligible for star review feature" --
// and separately, "Don't rely on human editors to create, curate, or compile
// ratings information for local businesses", which is what MANUAL_REVIEWS is.
// Having real reviews on the page does NOT make this eligible, and the note
// in schema.ts used to imply it did.
check("no aggregateRating in the business markup",
  !/aggregateRating:/.test(schema) && !/"aggregateRating"/.test(schema),
  "reviews about us, on our site, are self-serving however genuine they are");

check("the reason is recorded where someone would add it",
  /self-serving/i.test(schema) && /review-snippet/.test(schema),
  "with the link to Google's own wording, so it is not re-litigated from memory");

console.log(fails ? `\n${fails} FAILED` : "\nAll review checks passed.");
process.exit(fails ? 1 : 0);
