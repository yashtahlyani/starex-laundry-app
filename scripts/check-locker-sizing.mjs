// The three rules the owner gave on 24 Dec 2026, checked rather than trusted:
//
//   1. "if the weight is above min, let's say more 20lbs, or if he brought a
//      blanket or smth, assign him the upper bigger locks or cabinet"
//   2. "the timings of that, like he has talked to a mall which is till 8,
//      some would be 24 hours"
//   3. "after uploading the image only the codelock will be generated"
//
//   node scripts/check-locker-sizing.mjs
//
// Pure logic, no database and no network. Every one of these is a rule whose
// failure is silent: a duvet sent to a cubby is a phone call the next morning,
// a mall shown as open at 9pm is someone's wasted evening, and a proof path
// that validates loosely is a code issued with no photo behind it. None of
// them throws, so none of them shows up without a check like this.

import {
  BULKY_ITEM_NAMES, isBulkyItem, selectionHasBulkyItem,
  lookupCatalogItem, itemKey, CATALOG,
} from "../lib/pricing.ts";
import {
  preferredCompartment, BULKY_WEIGHT_LBS,
  describeLockerHours, isLockerOpenNow, formatClock, minutesNowAtLockers,
} from "../lib/lockers.ts";
import { isValidProofPath, sniffImageType, extensionForImage } from "../lib/lockerProof.ts";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const K = name => itemKey("dry-clean", name);

// ── 1. Every bulky name still exists ────────────────────────────────────────
// BULKY_ITEM_NAMES matches on strings. A rename in the catalogue would drop an
// item out of the list in total silence, and the first anyone would hear is a
// customer standing in front of a cubby holding a rolled rug.
console.log("--- every bulky name is a real catalogue item ---\n");
const allNames = new Set(
  CATALOG.flatMap(t => t.sections.flatMap(s => s.items)).map(i => i.name),
);
for (const name of BULKY_ITEM_NAMES) {
  check(`"${name}" is in the catalogue`, allNames.has(name),
    allNames.has(name) ? "found" : "NOT FOUND — renamed or removed");
}

// ── 2. Bedding counts without being listed ──────────────────────────────────
console.log("\n--- bedding is bulky without being named ---\n");
const bedding = CATALOG
  .flatMap(t => t.sections.flatMap(s => s.items))
  .filter(i => i.bedding);
check("every bedding item is bulky", bedding.length > 0 && bedding.every(isBulkyItem),
  `${bedding.length} bedding item(s), all bulky`);
check("a shirt is not bulky", !isBulkyItem(lookupCatalogItem(K("Shirt / T-Shirt")).item),
  "Shirt / T-Shirt -> not bulky");

// ── 3. The owner's sizing rule ──────────────────────────────────────────────
console.log("\n--- which door an order gets ---\n");

const blanket = { [K("King / Double Blanket")]: 1 };
check("a blanket in the basket is detected",
  selectionHasBulkyItem(blanket), "King / Double Blanket -> bulky");
check("four shirts are not",
  !selectionHasBulkyItem({ [K("Shirt / T-Shirt")]: 4 }), "4 shirts -> not bulky");
check("a zero quantity does not count",
  !selectionHasBulkyItem({ [K("King / Double Blanket")]: 0 }), "qty 0 -> not bulky");

const cases = [
  // [description, opts, expected kind]
  ["a blanket, whatever the size says",
    { size: "small", hasBulkyItem: true, serviceId: "wash-fold" }, "hanging"],
  [`exactly ${BULKY_WEIGHT_LBS} lb is over the line`,
    { size: "small", weightLbs: BULKY_WEIGHT_LBS, serviceId: "wash-fold" }, "hanging"],
  [`${BULKY_WEIGHT_LBS - 1} lb is not`,
    { size: "small", weightLbs: BULKY_WEIGHT_LBS - 1, serviceId: "wash-fold" }, "bag"],
  ["two or more bags",
    { size: "large", serviceId: "wash-fold" }, "hanging"],
  ["dry cleaning comes back on hangers",
    { size: "small", serviceId: "dry-clean" }, "hanging"],
  ["ironing does too",
    { size: "small", serviceId: "ironing" }, "hanging"],
  ["one small bag of wash & fold gets a cubby",
    { size: "small", serviceId: "wash-fold" }, "bag"],
  ["nothing known at all still answers",
    {}, "bag"],
];
for (const [desc, opts, expected] of cases) {
  const got = preferredCompartment(opts);
  check(desc, got.kind === expected, `${got.kind} — ${got.reason}`);
}

// ── 4. Opening hours ────────────────────────────────────────────────────────
console.log("\n--- opening hours ---\n");

const none = { open_24h: false, access_opens: null, access_closes: null, hours_note: null };
const mall = { open_24h: false, access_opens: "07:00", access_closes: "20:00", hours_note: null };
const always = { open_24h: true, access_opens: null, access_closes: null, hours_note: null };
const lateLobby = { open_24h: false, access_opens: "06:00", access_closes: "01:00", hours_note: null };
const noteOnly = { ...none, hours_note: "Ask the concierge" };

check("24-hour banks say so", describeLockerHours(always) === "Open 24 hours",
  describeLockerHours(always));
check("the mall reads as a window", describeLockerHours(mall) === "7:00 am – 8:00 pm",
  describeLockerHours(mall));
check("midnight formats as 12:00 am", formatClock("00:00") === "12:00 am", formatClock("00:00"));
check("noon formats as 12:00 pm", formatClock("12:00") === "12:00 pm", formatClock("12:00"));
check("postgres time with seconds parses", formatClock("20:00:00") === "8:00 pm", formatClock("20:00:00"));
check("unknown hours say nothing", describeLockerHours(none) === null, String(describeLockerHours(none)));
check("a note is used when there is no window",
  describeLockerHours(noteOnly) === "Ask the concierge", String(describeLockerHours(noteOnly)));
check("rubbish is not rendered as a time", formatClock("not-a-time") === null,
  String(formatClock("not-a-time")));

// Fixed instants, so this cannot pass in the morning and fail at night.
// 2026-12-24T20:00:00Z is 3:00 pm in Toronto (EST, UTC-5).
const at3pm = new Date("2026-12-24T20:00:00Z");
const at9pm = new Date("2026-12-25T02:00:00Z");   // 9:00 pm Toronto
const at2am = new Date("2026-12-25T07:00:00Z");   // 2:00 am Toronto

check("the clock is read in Toronto, not UTC", minutesNowAtLockers(at3pm) === 15 * 60,
  `${minutesNowAtLockers(at3pm)} minutes past midnight (expected 900)`);
check("the mall is open at 3pm", isLockerOpenNow(mall, at3pm) === true, "open");
check("the mall is shut at 9pm", isLockerOpenNow(mall, at9pm) === false, "closed");
check("a 24-hour bank is open at 2am", isLockerOpenNow(always, at2am) === true, "open");
check("a lobby open till 1am is open at 9pm", isLockerOpenNow(lateLobby, at9pm) === true, "open");
check("and still open at 2am", isLockerOpenNow(lateLobby, at2am) === false,
  `${isLockerOpenNow(lateLobby, at2am)} — 2am is past the 1am close`);
check("unknown hours claim nothing", isLockerOpenNow(none, at9pm) === null, "null");

// ── 5. The proof-photo gate ─────────────────────────────────────────────────
console.log("\n--- the photo that unlocks the code ---\n");

const good = "pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg";
check("a path this system wrote is accepted", isValidProofPath(good), good);

const bad = [
  ["empty", ""],
  ["not a string", 42],
  ["null", null],
  ["traversal", "pending/../../etc/passwd"],
  ["escaping the prefix", "../pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg"],
  ["another folder", "orders/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg"],
  ["no prefix", "0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg"],
  ["nested", "pending/sub/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg"],
  ["an executable extension", "pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.svg"],
  ["html", "pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.html"],
  ["no extension", "pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9"],
  ["not a uuid", "pending/hello.jpg"],
  ["trailing junk", good + "?x=1"],
  ["a newline smuggled in", "pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.jpg\n../x"],
];
for (const [desc, value] of bad) {
  check(`rejected: ${desc}`, !isValidProofPath(value), JSON.stringify(value));
}

// ── 6. The file really is an image ──────────────────────────────────────────
// A bucket that trusts Content-Type will hold an HTML file named .png, served
// from our own storage domain. The first bytes decide.
console.log("\n--- uploads are sniffed, not trusted ---\n");

const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(16)]);
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(16)]);
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(8)]);
const heic = Buffer.concat([Buffer.alloc(4), Buffer.from("ftyp"), Buffer.from("heic"), Buffer.alloc(8)]);
const html = Buffer.from("<!DOCTYPE html><script>alert(1)</script>                ");
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>  ');

check("jpeg", sniffImageType(jpeg) === "image/jpeg", String(sniffImageType(jpeg)));
check("png", sniffImageType(png) === "image/png", String(sniffImageType(png)));
check("webp", sniffImageType(webp) === "image/webp", String(sniffImageType(webp)));
check("heic (every iPhone)", sniffImageType(heic) === "image/heic", String(sniffImageType(heic)));
check("html is refused", sniffImageType(html) === null, String(sniffImageType(html)));
check("svg is refused", sniffImageType(svg) === null, String(sniffImageType(svg)));
check("an empty file is refused", sniffImageType(Buffer.alloc(0)) === null,
  String(sniffImageType(Buffer.alloc(0))));
check("a truncated header is refused", sniffImageType(Buffer.from([0xff, 0xd8])) === null,
  String(sniffImageType(Buffer.from([0xff, 0xd8]))));

// Every type the sniffer can return must produce an extension the path
// validator then accepts, or an upload succeeds and the booking refuses it.
console.log("\n--- the upload path and the gate agree ---\n");
for (const buf of [jpeg, png, webp, heic]) {
  const type = sniffImageType(buf);
  const path = `pending/0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9.${extensionForImage(type)}`;
  check(`${type} round-trips to an accepted path`, isValidProofPath(path), path);
}

console.log(fails ? `\n${fails} FAILED` : "\nAll locker sizing, hours and proof checks passed.");
process.exit(fails ? 1 : 0);
