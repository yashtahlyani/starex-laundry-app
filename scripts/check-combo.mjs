// Proves the 5-for-$50 combo does not absorb items it is not meant to.
//
//   node scripts/check-combo.mjs
//
// This exists because the combo has given work away before: pieceCount was
// once itemCount, the estimator counted lines instead of pieces, and a sixth
// garment went free. The failure is quiet -- nobody notices a combo being too
// generous until the month's numbers are wrong -- so the exclusions are
// checked rather than trusted.
//
// Add a case here whenever the owner marks another item "not in the combo".

import {
  buildEstimate, DRY_CLEAN_COMBO, lookupCatalogItem, itemKey, CATALOG,
} from "../lib/pricing.ts";

const K = name => itemKey("dry-clean", name);
const money = n => "$" + n.toFixed(2);
const near = (a, b) => Math.abs(a - b) < 0.005;

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const PARKA   = "Parka / Canada Goose Style Jacket";
const FEATHER = "Feather Duvet / Comforter / Blanket";
const QUEEN   = "Queen Duvet / Comforter / Quilt";
const SHIRT   = "Shirt / T-Shirt";

console.log("--- everything currently excluded ---\n");
const excluded = CATALOG
  .flatMap(t => t.sections.flatMap(s => s.items))
  .filter(i => i.comboExcluded)
  .sort((a, b) => a.price - b.price);
console.log("        " + excluded.map(i => `${i.name} ${money(i.price)}`).join("\n        ") + "\n");

console.log("--- the two the owner marked on 27 Nov 2026 ---\n");
for (const n of [PARKA, FEATHER]) {
  const it = lookupCatalogItem(K(n))?.item;
  check(`${n} is out of the combo`, it?.comboExcluded === true,
    `${money(it?.price ?? 0)}, comboExcluded=${it?.comboExcluded}`);
}

console.log("\n--- a parka cannot ride the combo ---\n");
// 4 shirts + a parka is exactly 5 pieces, and the combo fills itself most
// expensive first -- so without the flag the coat would go free. The price
// is read from the catalog rather than typed here: it was hardcoded at
// $39.99 and went stale the day the owner raised it (21 Dec 2026).
const PARKA_PRICE = lookupCatalogItem(K(PARKA))?.item.price ?? 0;
const sel = { [K(SHIRT)]: 4, [K(PARKA)]: 1 };
const e = buildEstimate({ serviceId: "dry-clean", selection: sel, isCombo: true });
const parka = e.lines.find(l => l.name === PARKA);
check("parka is still billed", parka && near(parka.lineTotal, PARKA_PRICE) && parka.comboCovered === 0,
  `billed ${money(parka?.lineTotal ?? 0)}, comboCovered=${parka?.comboCovered}`);
check("total is the combo plus the parka", near(e.subtotal, DRY_CLEAN_COMBO.priceCad + PARKA_PRICE),
  `${money(e.subtotal)} = ${money(DRY_CLEAN_COMBO.priceCad)} + ${money(PARKA_PRICE)}`);

console.log("\n--- a feather duvet cannot take the one blanket slot ---\n");
// The combo includes "1 blanket or quilt". The feather one is excluded, so it
// must neither go free nor use up the slot an ordinary duvet is entitled to.
const sel2 = { [K(SHIRT)]: 4, [K(FEATHER)]: 1, [K(QUEEN)]: 1 };
const e2 = buildEstimate({ serviceId: "dry-clean", selection: sel2, isCombo: true });
const feather = e2.lines.find(l => l.name === FEATHER);
const queen   = e2.lines.find(l => l.name === QUEEN);
check("feather duvet is billed", feather && near(feather.lineTotal, 49.99),
  `billed ${money(feather?.lineTotal ?? 0)}`);
check("the ordinary duvet still rides the blanket slot",
  queen && queen.comboCovered === 1 && near(queen.lineTotal, 0),
  `queen comboCovered=${queen?.comboCovered}, billed ${money(queen?.lineTotal ?? 0)}`);

console.log("\n--- ordinary bedding is untouched ---\n");
const e3 = buildEstimate({ serviceId: "dry-clean", selection: { [K(SHIRT)]: 4, [K(QUEEN)]: 1 }, isCombo: true });
check("4 shirts + a queen duvet is still just the combo", near(e3.subtotal, DRY_CLEAN_COMBO.priceCad),
  money(e3.subtotal));

console.log("\n--- and the page still warns when the combo is the worse deal ---\n");
// comboSavingCad is itemized minus combo, so NEGATIVE means the combo costs
// more. app/book/page.tsx gates its warning on exactly that (`comboCostsMore`
// = comboSavingCad < 0), which matters here: excluding the parka is what
// makes this basket worse on the combo, and the customer has to be told
// rather than left to find it on the bill.
const itemized = buildEstimate({ serviceId: "dry-clean", selection: sel, isCombo: false });
check("the basket with a parka costs more on the combo, and the estimate says so",
  e.comboSavingCad !== null && e.comboSavingCad < 0,
  `combo ${money(e.total)} vs itemized ${money(itemized.total)} -> warns "costs ${money(Math.abs(e.comboSavingCad ?? 0))} more"`);

console.log(fails ? `\n${fails} FAILED` : "\nAll combo exclusion checks passed.");
process.exit(fails ? 1 : 0);
