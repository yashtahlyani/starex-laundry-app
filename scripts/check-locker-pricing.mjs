// The $40 minimum is a hard price floor, not a warning. These checks prove a
// locker booking escapes it and an ordinary booking still does not.
//
//   npx tsx scripts/check-locker-pricing.mjs
//
// The case that matters is the first one: before lib/lockers.ts existed, a
// resident who dropped a single shirt in a lobby locker and booked on the
// site was billed $40 for a $4.99 shirt.

import { buildEstimate, MINIMUM_ORDER, calculateHst } from "../lib/pricing.ts";
import { isLockerOrder, lockerNote, lockerAddress } from "../lib/lockers.ts";
import { readFileSync } from "node:fs";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const shirt = { "dry-clean::Shirt / T-Shirt": 1 };

console.log("--- one shirt in a locker ---\n");
const normal = buildEstimate({ serviceId: "dry-clean", selection: shirt });
const locker = buildEstimate({ serviceId: "dry-clean", selection: shirt, waiveMinimum: true });

check("ordinary booking still hits the floor",
  normal.subtotal === MINIMUM_ORDER.standardCad && normal.minimumApplied === true,
  `raw $${normal.rawSubtotal} -> charged $${normal.subtotal} (minimumApplied=${normal.minimumApplied})`);

check("locker booking is charged for the shirt",
  locker.subtotal === locker.rawSubtotal && locker.minimumApplied === false,
  `raw $${locker.rawSubtotal} -> charged $${locker.subtotal} (minimumApplied=${locker.minimumApplied})`);

check("that is the 8x overcharge, gone",
  normal.total > locker.total * 5,
  `was $${normal.total.toFixed(2)} with HST, now $${locker.total.toFixed(2)}`);

console.log("\n--- by weight: 2 lb of wash & fold ---\n");
const wNormal = buildEstimate({ serviceId: "wash-fold", weightLbs: 2 });
const wLocker = buildEstimate({ serviceId: "wash-fold", weightLbs: 2, waiveMinimum: true });
check("ordinary 2 lb still floored", wNormal.subtotal === MINIMUM_ORDER.standardCad,
  `$${wNormal.rawSubtotal} -> $${wNormal.subtotal}`);
check("locker 2 lb charged at the real rate", wLocker.subtotal === wLocker.rawSubtotal,
  `$${wLocker.rawSubtotal} -> $${wLocker.subtotal}`);

console.log("\n--- a basket already over the minimum is untouched ---\n");
const big = { "dry-clean::Gents Suit 3 Pcs": 2 };
const bigNormal = buildEstimate({ serviceId: "dry-clean", selection: big });
const bigLocker = buildEstimate({ serviceId: "dry-clean", selection: big, waiveMinimum: true });
check("same price either way", bigNormal.total === bigLocker.total,
  `$${bigNormal.total.toFixed(2)} both ways`);

console.log("\n--- no estimate claims a minimum it is not applying ---\n");
check("waived estimate reports no minimum", locker.minimumCad === 0 && wLocker.minimumCad === 0,
  `minimumCad ${locker.minimumCad} / ${wLocker.minimumCad}`);

console.log("\n--- marking and detecting a locker order ---\n");
const site = { slug: "test-only", building: "Test Tower", address: "1 Test St, Brampton, ON L6X 1A1", compartments: 6, active: true };
const note = lockerNote(site, "1204");
check("note marks the order", isLockerOrder(note), note);
check("an ordinary note does not", !isLockerOrder("Order size: Medium. Buzzer 12."), "plain note -> not a locker order");
check("empty notes do not", !isLockerOrder("") && !isLockerOrder(null) && !isLockerOrder(undefined), "empty/null/undefined -> false");
check("driver gets the building, not the suite alone",
  lockerAddress(site, "1204").includes("1 Test St") && lockerAddress(site, "1204").includes("1204"),
  lockerAddress(site, "1204"));

console.log("\n--- an unknown slug must never waive the minimum ---\n");
// This used to be checked against LOCKER_SITES, a hardcoded array. Banks live
// in the database now, so that array is gone and these three checks crashed
// the whole script on import -- silently, since nothing runs it on a hook.
// They are rewritten against the guarantee that actually protects the money
// today: the client waives the $40 floor optimistically, on a slug anyone can
// type into the URL, and the only reason that is safe is that the server
// never prices from what the browser sends. Staff set `price` on weigh-in.
// If a future change makes the booking route trust a client estimate, a
// forged ?locker= slug starts costing real money -- so the absence is checked
// rather than assumed.
const route = readFileSync(new URL("../app/api/bookings/route.ts", import.meta.url), "utf8");
check("the booking route never builds an estimate from the request",
  !/buildEstimate/.test(route),
  /buildEstimate/.test(route) ? "FOUND buildEstimate in the booking route" : "none in app/api/bookings/route.ts");
check("the booking route never waives a minimum",
  !/waiveMinimum/.test(route),
  "no waiveMinimum in app/api/bookings/route.ts");
check("an unresolved slug falls back to a doorstep pickup, not a free pass",
  /doorstep pickup instead/.test(route),
  "route has the doorstep fallback for an unresolved slug");

console.log("\n--- the no-minimum promise is per bank, not per locker ---\n");
// waive_minimum is a column, not a constant. A lobby bank in a condo the
// owner has an arrangement with waives the $40 floor; a bank in a mall or a
// shop front may well not, and nobody has decided yet (owner, 24 Dec 2026 --
// the retail hosts are still being negotiated).
//
// So the promise has to follow the bank. The failure this guards against is
// subtle and expensive in the other direction from the one above: a page that
// promises "no minimum order" on the strength of ?locker= being present, at a
// bank where the owner never agreed to it. She reads the promise, sends one
// shirt, and either he eats the difference or she is billed $40 after being
// told she would not be. Both are worse than never making the promise.
const book = readFileSync(new URL("../app/book/page.tsx", import.meta.url), "utf8");
const slugRoute = readFileSync(new URL("../app/api/lockers/[slug]/route.ts", import.meta.url), "utf8");
const sitePage = readFileSync(new URL("../app/lockers/[slug]/page.tsx", import.meta.url), "utf8");
const modal = readFileSync(new URL("../components/LockerNoMinimumModal.tsx", import.meta.url), "utf8");

check("the bank's own answer reaches the browser",
  /noMinimum:\s*site\.waive_minimum/.test(slugRoute),
  "/api/lockers/[slug] returns noMinimum from waive_minimum");

check("the booking form stores what the bank said",
  /setLockerNoMinimum\(site\.noMinimum !== false\)/.test(book),
  "book/page.tsx reads noMinimum off the API response");

// `!== false` rather than `=== true`: on first paint the answer has not
// arrived yet, and a $40 floor that appears and then vanishes is worse than
// one that was never shown. Null means "not yet", only an explicit false
// turns the minimum back on.
check("an unknown answer is optimistic, an explicit no is honoured",
  /const lockerWaivesMinimum = isLockerBooking && lockerNoMinimum !== false;/.test(book),
  "lockerWaivesMinimum = isLockerBooking && lockerNoMinimum !== false");

// Every price that could be waived must be waived on the per-site flag. If
// any of these reverts to isLockerBooking, pricing silently detaches from
// what the bank actually agreed to.
const waiveArgs = [...book.matchAll(/waiveMinimum[:=]\s*\{?([A-Za-z]+)/g)].map(m => m[1]);
check("every price is waived on the per-site flag",
  waiveArgs.length > 0 && waiveArgs.every(a => a === "lockerWaivesMinimum"),
  waiveArgs.length ? `${waiveArgs.length} call site(s): ${[...new Set(waiveArgs)].join(", ")}` : "NONE FOUND");

// And so must every sentence that makes the promise in words. A price that is
// right under copy that is wrong still gets the complaint.
const promises = [...book.matchAll(/\{\s*(lockerSite|isLockerBooking|lockerWaivesMinimum|issuedLocker)\b[^}]{0,400}?No minimum/gs)]
  .map(m => m[1]);
check("every no-minimum sentence is gated on the per-site flag",
  promises.length > 0 && promises.every(g => g === "lockerWaivesMinimum" || g === "issuedLocker"),
  promises.length ? `${promises.length} sentence(s), gated on: ${[...new Set(promises)].join(", ")}` : "NONE FOUND");

check("the confirmation screen does not promise it on the slug alone",
  /issuedLocker\s*\n?\s*\?\s*lockerWaivesMinimum/.test(book),
  "the issued-locker line checks lockerWaivesMinimum before claiming no minimum");

check("the popup only fires where the minimum is actually waived",
  /\{lockerWaivesMinimum && lockerSite && <LockerNoMinimumModal/.test(book) &&
  /\{site\.waive_minimum && <LockerNoMinimumModal/.test(sitePage),
  "gated on lockerWaivesMinimum (/book) and site.waive_minimum (/lockers/[slug])");

check("the popup is shown once across both pages",
  /starex\.locker\.no-minimum\.seen/.test(modal) &&
  (modal.match(/sessionStorage/g) ?? []).length >= 2,
  "one shared sessionStorage key, read and written");

check("the popup never blocks the page",
  /Escape/.test(modal) && /onClick=\{dismiss\}/.test(modal) && /aria-modal/.test(modal),
  "escape key, backdrop click, labelled dialog");

console.log(fails ? `\n${fails} FAILED` : "\nAll locker pricing checks passed.");
process.exit(fails ? 1 : 0);
