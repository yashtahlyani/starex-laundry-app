// Proves the two items the owner asked for on 1 Dec 2026 are priced
// correctly in BOTH dry cleaning and same-day.
//
//   node scripts/check-kurta.mjs
//
// The reason this is checked rather than eyeballed: same-day does not have
// its own price list. It reads the dry-cleaning list and adds a surcharge,
// so "add it to same day as well" is satisfied by the absence of a second
// entry -- which is exactly the kind of thing that looks like an omission
// to the next person and gets "fixed" into a duplicate.

import {
  buildEstimate, lookupCatalogItem, itemKey, CATALOG, CATALOG_FOR_SERVICE,
  EXPRESS_SURCHARGE_RATE, DRY_CLEAN_COMBO, ironingPriceFrom,
} from "../lib/pricing.ts";

const K = name => itemKey("dry-clean", name);
const money = n => "$" + n.toFixed(2);
const near = (a, b) => Math.abs(a - b) < 0.005;

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const WANT = [
  { name: "Gents Kurta", price: 12.99 },
  { name: "Ladies Kurti", price: 14.99 },
];

console.log("--- the owner's two items are on the dry-cleaning list ---\n");
for (const w of WANT) {
  const it = lookupCatalogItem(K(w.name))?.item;
  check(`${w.name} is listed at ${money(w.price)}`,
    it && near(it.price, w.price),
    it ? `${money(it.price)}, from=${it.from}, pieces=${it.pieces ?? 1}` : "NOT FOUND");
}

console.log("\n--- and are not accidentally barred from the combo ---\n");
for (const w of WANT) {
  const it = lookupCatalogItem(K(w.name))?.item;
  check(`${w.name} still counts toward the ${DRY_CLEAN_COMBO.tagline} deal`,
    it && !it.comboExcluded, `comboExcluded=${it?.comboExcluded ?? false}`);
}

console.log("\n--- same-day covers them with no second entry ---\n");
// Same-day reads the dry-cleaning tab, so the items appear there for free.
check("same-day is served by the dry-cleaning list",
  JSON.stringify(CATALOG_FOR_SERVICE["express"]) === JSON.stringify(["dry-clean"]),
  `CATALOG_FOR_SERVICE.express = ${JSON.stringify(CATALOG_FOR_SERVICE["express"])}`);

for (const w of WANT) {
  const e = buildEstimate({ serviceId: "express", selection: { [K(w.name)]: 1 } });
  const line = e.lines.find(l => l.name === w.name);
  const sur = e.lines.find(l => l.key === "express-surcharge");
  // The surcharge is rounded to a cent before it is added, not after: half
  // of $12.99 is $6.495, which nothing can actually charge. So the expected
  // total is the garment plus the ROUNDED surcharge ($19.49), not the raw
  // 1.5x ($19.485). Wrote this the naive way first and it "failed" against
  // correct code.
  const expected = w.price + Math.round(w.price * EXPRESS_SURCHARGE_RATE * 100) / 100;
  check(`${w.name} same-day bills ${money(expected)}`,
    line && near(line.lineTotal, w.price) && sur && near(line.lineTotal + sur.lineTotal, expected),
    line
      ? `${money(line.lineTotal)} garment + ${money(sur?.lineTotal ?? 0)} surcharge = ${money(line.lineTotal + (sur?.lineTotal ?? 0))}`
      : "NOT PRICED");
}

console.log("\n--- each garment is listed once per price list ---\n");
// A duplicate entry is the specific failure the comment in pricing.ts warns
// about: adding them "to same day as well" by hand would list them twice,
// and same-day prices off the dry-cleaning list.
//
// This used to assert "exactly once in the whole catalog". That stopped being
// the right invariant on 24 Dec 2026, when the ironing list became a derived
// mirror of the dry-cleaning one (ironing is half of dry cleaning for every
// garment, per the owner) -- so every ironable garment now legitimately
// appears in two tabs. What still must not happen is the same name twice
// inside ONE list, and the only second home allowed is ironing, at half price.
for (const w of WANT) {
  const perTab = CATALOG.map(t => ({
    id: t.id,
    hits: t.sections.flatMap(s => s.items).filter(i => i.name === w.name),
  })).filter(t => t.hits.length > 0);

  const twice = perTab.filter(t => t.hits.length > 1);
  check(`${w.name} is listed once in each list that has it`,
    twice.length === 0,
    twice.length
      ? `duplicated inside: ${twice.map(t => `${t.id} (${t.hits.length}x)`).join(", ")}`
      : `in ${perTab.map(t => t.id).join(", ")}, once each`);

  const unexpected = perTab.map(t => t.id).filter(id => id !== "dry-clean" && id !== "ironing");
  check(`${w.name} lives only on the dry-cleaning and ironing lists`,
    perTab.some(t => t.id === "dry-clean") && unexpected.length === 0,
    unexpected.length ? `also in: ${unexpected.join(", ")}` : "dry-clean (+ ironing mirror)");

  // If it is on the ironing list, it must be the derived half price. A
  // hand-typed ironing line at the dry-cleaning price is the failure mode
  // this catches.
  const iron = perTab.find(t => t.id === "ironing")?.hits[0];
  if (iron) {
    check(`${w.name} irons at half the dry-cleaning price`,
      near(iron.price, ironingPriceFrom(w.price)),
      `${money(iron.price)} vs ${money(ironingPriceFrom(w.price))} derived from ${money(w.price)}`);
  }
}

console.log("\n--- a single kurta is cheaper than the two-piece line ---\n");
// The point of sitting them next to Kurta Pyjama. If this ever inverts,
// the cheaper option has stopped being the obvious one.
const single = lookupCatalogItem(K("Gents Kurta"))?.item;
const pair = lookupCatalogItem(K("Kurta Pyjama"))?.item;
check("one kurta costs less than the Kurta Pyjama set",
  single && pair && single.price < pair.price,
  `${money(single?.price ?? 0)} single vs ${money(pair?.price ?? 0)} for the 2-pc set`);

console.log(fails ? `\n${fails} FAILED` : "\nAll kurta/kurti checks passed.");
process.exit(fails ? 1 : 0);
