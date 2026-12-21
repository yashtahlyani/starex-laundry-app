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

console.log(fails ? `\n${fails} FAILED` : "\nAll locker pricing checks passed.");
process.exit(fails ? 1 : 0);
