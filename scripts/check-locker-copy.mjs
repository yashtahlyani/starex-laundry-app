// Every customer-facing sentence about a locker must match what the code
// actually does.
//
//   npx tsx scripts/check-locker-copy.mjs
//
// Two promises are asserted here, both of which the site got wrong while the
// implementation was right.
//
// 1. THE RETURN CODE IS A NEW CODE.
//    issueReturnCode() calls allocateAndIssue(), which picks whichever door is
//    free and spends a Codelocks credit on fresh digits. The door she dropped
//    into went back into the pool the moment the driver emptied it -- that is
//    the whole reason six doors can serve a building. Section 13 of the Terms
//    has always said so. The homepage, the directory, the booking screen and
//    the drop-off email all said the opposite, including in the one message
//    she keeps. The failure is not cosmetic: she walks to a door she no longer
//    has, types digits that no longer work, and concludes we lost her laundry.
//
// 2. A CLOSED DATE IS A BUSY DATE.
//    Holiday mode is how the owner stops bookings on a day the vans are
//    already committed. Telling a customer "we're closed" invites her to
//    wonder whether the shop is trading at all; telling her we are fully
//    booked moves her to a free slot instead.

import { readFileSync, readdirSync } from "node:fs";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

// Every file is checked unless it is named below. The first version of this
// script carried a hand-written list of customer-facing pages instead, and
// the list is what failed: it missed app/order/page.tsx, the tracking screen
// she refreshes right after booking, which went on telling her to keep a code
// that would be dead. A list of what to check is a list of what to forget, so
// the default is now "checked" and every exemption has to say why.
const SOURCE_ROOTS = ["app", "components", "lib"];

// Staff surfaces, where "the same code" is correct and must stay. Within a
// single leg the same digits really do lock and unlock -- that is NetCode
// Public mode -- so the driver's screen and the run board are right to say
// the customer was sent the same code they are looking at.
const STAFF_FACING = new Set([
  "app/api/lockers/orders/[code]/route.ts",   // driver's door screen
  "components/LockerRunBoard.tsx",            // owner's run board
  "components/AdminNewBooking.tsx",           // owner booking on her behalf
  "lib/codelocks.ts",                         // API client, explains the mode
  "lib/repositories/locker.repository.ts",    // allocation internals
  "lib/services/locker.service.ts",           // ditto
]);

const walk = (dir) => {
  const out = [];
  for (const entry of readdirSync(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else if (/\.(tsx?|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
};

const CUSTOMER_FACING = [
  ...SOURCE_ROOTS.flatMap(walk).filter((rel) => !STAFF_FACING.has(rel)),
  "supabase/whatsapp-templates/README.md",
];

check("every source file is covered unless exempted",
  CUSTOMER_FACING.length > 80 && CUSTOMER_FACING.includes("app/order/page.tsx"),
  `${CUSTOMER_FACING.length} files checked, ${STAFF_FACING.size} staff surfaces exempt`);

console.log("--- the return leg issues a NEW code ---\n");

// Strip JS/JSX comments before matching. The fix for this bug deliberately
// leaves a comment behind saying what the copy must NOT claim, and a checker
// that cannot tell a comment from a sentence would fail on the explanation of
// its own rule.
const stripComments = (src) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

// The claims that were actually shipped, as a customer would read them with
// line breaks and JSX whitespace collapsed.
const FORBIDDEN = [
  /same code (?:opens|reopens)[^.]{0,80}(?:comes? back|clean|returns?)/i,
  /same code (?:opens|reopens)[^.]{0,40}same (?:door|locker|compartment)/i,
  /the same one opens/i,
  /(?:collect|pick(?: it)? up)[^.]{0,40}same door/i,
  /same door[^.]{0,40}(?:comes? back|clean)/i,
];

// In the WhatsApp template file the message a customer receives is the fenced
// code block; everything in a `>` blockquote is a note to whoever edits it,
// including the note recording what the old wrong line said. Checking the
// prose would fail on the explanation of the rule rather than on a template.
const sendableText = (rel, src) =>
  rel.endsWith(".md")
    ? [...src.matchAll(/```[^\n]*\r?\n([\s\S]*?)```/g)].map((m) => m[1]).join("\n")
    : stripComments(src);

// And a pattern that matches nothing passes everything too. These are the
// four sentences that were actually live on the site and in the drop-off
// email; if an edit to FORBIDDEN stops catching them, the rule has quietly
// been switched off.
const SHIPPED_AND_WRONG = [
  "The same code opens it again when your laundry comes back clean \u2014 keep it.",
  "Keep this code \u2014 the same one opens your locker when your laundry comes back clean.",
  "We message you when it's back. The same code opens the same door.",
  "Leave your bag in the locker bank in your lobby, and collect it from the same door when it comes back clean.",
];
check("the rule still catches the sentences that shipped",
  SHIPPED_AND_WRONG.every((sentence) => FORBIDDEN.some((re) => re.test(sentence))),
  SHIPPED_AND_WRONG.map((s, i) =>
    FORBIDDEN.some((re) => re.test(s)) ? `#${i + 1} caught` : `#${i + 1} MISSED`).join(", "));

// A checker that reads nothing passes everything, which is the one failure a
// checker cannot report. Prove the extraction found the templates first.
const templates = sendableText("supabase/whatsapp-templates/README.md",
  read("supabase/whatsapp-templates/README.md"));
check("the WhatsApp template bodies were actually read",
  /Locker \{\{3\}\}/.test(templates) && /Code: \{\{4\}\}/.test(templates),
  `${templates.split("\n").filter(Boolean).length} lines of template text extracted`);

for (const rel of CUSTOMER_FACING) {
  const flat = sendableText(rel, read(rel)).replace(/\s+/g, " ");
  const hit = FORBIDDEN.find((re) => re.test(flat));
  check(`${rel} does not promise the same code or door back`,
    !hit,
    hit ? `MATCHED ${hit} -> ${flat.match(hit)[0]}` : "clean");
}

// And the implementation it has to match. If allocateAndIssue ever stops being
// how the return leg gets its door, the copy above becomes wrong in the other
// direction and this check is the warning.
const svc = read("lib/services/locker.service.ts");
const returnLeg = svc.slice(svc.indexOf("async issueReturnCode"));
check("the return leg really does allocate a fresh door",
  /allocateAndIssue\(\{[\s\S]{0,200}?purpose:\s*"pickup"/.test(returnLeg),
  "issueReturnCode -> allocateAndIssue({ purpose: 'pickup' })");

// The positive half: she must be TOLD a new code is coming. Silence is its own
// failure -- she keeps the drop-off message and waits for a door to open.
const book = read("app/book/page.tsx");
check("the booking screen says a new code is coming",
  /new code/i.test(book) && /different door/i.test(book),
  "confirmation screen mentions both the new code and the different door");

const notif = read("lib/notifications.ts");
check("the drop-off message says a new code is coming",
  /we'll send you a new code/i.test(notif),
  "drop-off email tells her to expect a fresh code");

check("the collection message still warns the door may differ",
  /may not be the same locker you dropped off at/i.test(notif),
  "pickup email keeps the wrong-door warning");

const dir = read("app/lockers/page.tsx");
check("the directory says a new code is coming",
  /new code/i.test(dir) && /different door/i.test(dir),
  "'Collect it clean' step promises a new code and may-differ door");

// The Terms are the version that was right all along; they are the contract,
// so the marketing has to agree with them rather than the other way round.
const terms = read("app/terms/page.tsx");
check("the Terms still state it",
  /fresh code/i.test(terms) && /different door/i.test(terms),
  "section 13 unchanged");

console.log("\n--- a closed date reads as a busy date ---\n");

const availability = read("lib/availability.ts");

check("the closed-window message says fully booked",
  /fully booked in that window/.test(availability) && !/not accepting/i.test(availability),
  "CLOSED_WINDOW_MESSAGE reframed");

check("the closed-date message says fully booked",
  /We're fully booked on that date/.test(book),
  "dateFullyClosed branch reframed");

// "No pickup windows left for today" is a different thing and must survive.
// It means the day has run out, not that the day was closed, and rewriting it
// as "fully booked" would be a claim we cannot support.
check("the too-late-today message is left honest",
  /No pickup windows left for today/.test(book) && /No appointment windows left for today/.test(book),
  "late-in-the-day copy untouched");

for (const rel of ["app/book/page.tsx", "lib/availability.ts"]) {
  const flat = stripComments(read(rel)).replace(/\s+/g, " ");
  check(`${rel} never tells a customer we are closed`,
    !/we(?:'re| are) closed/i.test(flat),
    "no 'we're closed' in customer copy");
}

console.log(fails ? `\n${fails} FAILED` : "\nAll locker copy checks passed.");
process.exit(fails ? 1 : 0);
