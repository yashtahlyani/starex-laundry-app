// The ironing list is no longer typed in. It is derived from the dry cleaning
// list at half price, per the owner on 24 Dec 2026:
//
//   "ironing is 50% of dry cleaning for all ... if there's anything not in
//    ironing add it using the reference of dry clean"
//
//   node scripts/check-ironing.mjs
//
// Deriving a price list removes one class of bug (the two lists disagreeing)
// and introduces another: everything now depends on dry cleaning SECTION and
// ITEM names that nothing enforces. Rename a section and a whole block of the
// ironing tab vanishes. Rename an item and it quietly leaves the exclusion
// list, so a carpet appears at $37.49 to iron. Neither throws, neither shows
// up in a build, and both are live price-list errors.
//
// So the names are checked, the arithmetic is checked, and the few places
// that still hardcode an ironing item name or a "from $X" figure are checked
// against the catalogue they claim to describe.

import {
  CATALOG, IRONING_RATE_OF_DRY_CLEAN, ironingPriceFrom, NOT_IRONABLE,
  itemKey, lookupCatalogItem,
} from "../lib/pricing.ts";
import { readFileSync } from "node:fs";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};
const money = v => "$" + v.toFixed(2);

const iron = CATALOG.find(t => t.id === "ironing");
const dry = CATALOG.find(t => t.id === "dry-clean");
const ironItems = iron.sections.flatMap(s => s.items);
const dryItems = dry.sections.flatMap(s => s.items);
const dryByName = new Map(dryItems.map(i => [i.name, i]));

// ── 1. The rule holds on every line ─────────────────────────────────────────
console.log("--- every ironing price is at most half the dry cleaning price ---\n");

let over = 0;
let derived = 0;
for (const item of ironItems) {
  const source = dryByName.get(item.name);
  if (!source) continue;            // ironing-only, checked separately below
  derived++;
  const expected = ironingPriceFrom(source.price);
  if (item.price !== expected || item.price > source.price * IRONING_RATE_OF_DRY_CLEAN) {
    over++;
    console.log(`        ${item.name}: ${money(item.price)} vs dry ${money(source.price)}`);
  }
}
check(`all ${derived} derived lines are exactly half, rounded down`, over === 0,
  over === 0 ? "none above the rule" : `${over} line(s) wrong`);

// The page says "half the dry cleaning price". A line a cent over makes that
// sentence false, which is the whole reason the rounding goes down.
check("no line rounds UP past the stated rule",
  ironItems.every(i => {
    const s = dryByName.get(i.name);
    return !s || i.price <= s.price / 2;
  }), "every derived price <= 50%");

// ── 2. The arithmetic, on its own ───────────────────────────────────────────
console.log("\n--- the rounding ---\n");
const rounding = [
  [4.99, 2.49], [6.99, 3.49], [9.99, 4.99], [12.99, 6.49], [19.99, 9.99],
  [22.99, 11.49], [24.99, 12.49], [29.99, 14.99], [34.99, 17.49],
  [99.99, 49.99], [249.99, 124.99],
];
for (const [input, expected] of rounding) {
  const got = ironingPriceFrom(input);
  check(`${money(input)} -> ${money(expected)}`, got === expected, money(got));
}
check("nothing is ever free", ironingPriceFrom(0.01) >= 0.49, money(ironingPriceFrom(0.01)));

// ── 3. The exclusion list still points at real things ───────────────────────
// A rename here is the dangerous one: the item silently stops being excluded
// and a carpet turns up on the ironing list at half price.
console.log("\n--- nothing unironable is listed ---\n");
for (const name of NOT_IRONABLE) {
  const inCatalogue = dryByName.has(name);
  check(`"${name}" is still a dry cleaning item`, inCatalogue,
    inCatalogue ? "found" : "NOT FOUND — renamed, so it is no longer excluded");
}
const leaked = NOT_IRONABLE.filter(nm => ironItems.some(i => i.name === nm));
check("none of them reached the ironing list", leaked.length === 0,
  leaked.length ? leaked.join(", ") : "none");

// ── 4. Everything else DID reach it ─────────────────────────────────────────
console.log("\n--- every other garment is priced ---\n");
const ironNames = new Set(ironItems.map(i => i.name));
const excluded = new Set(NOT_IRONABLE);
const missed = dryItems.map(i => i.name).filter(nm => !excluded.has(nm) && !ironNames.has(nm));
check("no ironable garment is missing from the ironing tab", missed.length === 0,
  missed.length ? missed.join(", ") : `${ironNames.size} item(s) listed`);
check("the tab is not empty and has sections", iron.sections.length >= 2 && ironItems.length > 12,
  `${iron.sections.length} sections, ${ironItems.length} items`);

// Every section the builder reads from must exist, or a whole block vanishes.
const dryTitles = new Set(dry.sections.map(s => s.title));
for (const t of ["Everyday & Formal Wear", "Outerwear & Occasion", "Bedding",
                 "Curtains, Drapery & Household", "Special Care"]) {
  check(`dry cleaning section "${t}" still exists`, dryTitles.has(t),
    dryTitles.has(t) ? "found" : "RENAMED — the ironing tab lost a block");
}

// ── 5. The combo cannot touch ironing ───────────────────────────────────────
// comboExcluded deliberately does not carry across. That is only safe while
// the 5-for-$50 deal stays dry-cleaning-only.
console.log("\n--- the combo stays out of the ironing tab ---\n");
check("no ironing item carries comboExcluded",
  ironItems.every(i => i.comboExcluded === undefined),
  "none — the combo is dry cleaning only");

// ── 6. Hardcoded references still resolve ───────────────────────────────────
// resolve() in PriceCalculator drops a miss SILENTLY. One of its three
// ironing rows had been wrong for weeks and the component simply rendered
// two. A silent miss is exactly what a check is for.
console.log("\n--- the places that still name an ironing item by hand ---\n");
const calc = readFileSync(new URL("../components/PriceCalculator.tsx", import.meta.url), "utf8");
const named = [...calc.matchAll(/\{\s*tab:\s*"(\w[\w-]*)",\s*name:\s*"([^"]+)"\s*\}/g)]
  .map(m => ({ tab: m[1], name: m[2] }));
check("PriceCalculator names at least one of each tab", named.length > 0, `${named.length} reference(s)`);
for (const ref of named) {
  const found = lookupCatalogItem(itemKey(ref.tab, ref.name));
  check(`${ref.tab} / ${ref.name}`, !!found,
    found ? money(found.item.price) : "NOT IN THE CATALOGUE — renders as nothing");
}

// "From $1.99" appears on the booking page and the services page. It is the
// cheapest ironing line, and the cheapest line is now mostly derived — so a
// dry cleaning price change could make that copy wrong.
console.log("\n--- the \"From $X\" copy matches the cheapest line ---\n");
const cheapest = Math.min(...ironItems.map(i => i.price));
for (const file of ["../app/book/page.tsx", "../app/services/page.tsx"]) {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  const quoted = [...src.matchAll(/From \$(\d+\.\d\d)/g)].map(m => Number(m[1]));
  const ironingLine = /id: "ironing"[\s\S]{0,400}?From \$(\d+\.\d\d)/.exec(src);
  if (!ironingLine) { check(`${file} quotes an ironing price`, false, "no 'From $X' near the ironing entry"); continue; }
  const stated = Number(ironingLine[1]);
  check(`${file} says From ${money(stated)}`, stated === cheapest,
    `cheapest ironing line is ${money(cheapest)}${quoted.length ? "" : ""}`);
}

console.log(fails ? `\n${fails} FAILED` : "\nAll ironing checks passed.");
process.exit(fails ? 1 : 0);
