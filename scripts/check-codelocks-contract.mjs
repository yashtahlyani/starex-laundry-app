// Our Codelocks client, checked against the published v4 documentation.
//
//   npx tsx scripts/check-codelocks-contract.mjs
//
// Every assertion below is fed the EXACT response body the documentation
// prints for that endpoint, so these are not tests of our own assumptions --
// they are tests that our parsers survive the real shapes.
//
// The client was written from Codelocks' written answers before the developer
// portal was reachable, and reading the actual reference on 25 Dec 2026 found
// six places where it was wrong. Two of them were fatal: the duration parser
// read fields that do not exist, which made every duration look zero-length
// and single-use, and the service then refused to issue any code at all. The
// whole locker programme would have failed on its first real booking.

import {
  getDurations, parseLockTime, formatStart, startForRule, startOfLockDay,
  usableHours, toImportTimeCode, roundStartDown, LOCK_MODEL, LOCK_TIMEZONE,
  CodelocksError,
} from "../lib/codelocks.ts";
import { readFileSync } from "node:fs";

let fails = 0;
const check = (name, ok, got) => {
  if (!ok) fails++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}\n        ${got}`);
};

const src = readFileSync(new URL("../lib/codelocks.ts", import.meta.url), "utf8");
const service = readFileSync(new URL("../lib/services/locker.service.ts", import.meta.url), "utf8");

console.log("--- what the documentation confirms ---\n");

// GET /u/4/models lists KL1060C2 as "KL1000 NetCode G3" with ["audit","netcode"].
// This was a guess when it was written and it turns out to be the right one.
check("the model string is the documented one",
  LOCK_MODEL === "KL1060C2",
  `${LOCK_MODEL} = "KL1000 NetCode G3" in GET /u/4/models`);

check("the host and both planes are as documented",
  /api-connect\.codelocks\.io/.test(src) && /\/n\/4/.test(src) && /\/u\/4/.test(src),
  "api-connect.codelocks.io, /n/4 and /u/4");

check("the key travels as x-api-key",
  /headers\["x-api-key"\]/.test(src),
  "per-organisation key, no token exchange");

check("the whole key is never logged",
  /slice\(0, 4\)/.test(src) && !/console\.log\([^)]*apiKey\(\)/.test(src),
  "keyFingerprint shows four characters; Codelocks asks for no more");

console.log("\n--- errors are three flat keys ---\n");

// { "error": "unknown_model", "error_code": "C7240", "message": "..." }
check("error_code is read from the documented field",
  /body\?\.error_code/.test(src) && !/body\?\.error\?\.code/.test(src),
  "error_code, not error.code -- error is a string");

check("the stable machine name is kept too",
  /typeof body\?\.error === "string"/.test(src),
  "`error` is what the docs say to branch on");

check("the human message is not parsed",
  !/message.*\.includes\(|test\(body\?\.message/.test(src),
  'docs: "may be reworded at any time. Do not parse it."');

const e502 = new CodelocksError("x", "C7131", 502, "generator_unreachable");
const e500 = new CodelocksError("x", "C7130", 500, "generator_not_configured");
const e400 = new CodelocksError("x", "C7121", 400, "start_not_permitted");
check("only the documented 'safe to retry' statuses are retryable",
  e502.retryable && !e500.retryable && !e400.retryable,
  "502 retryable; 500 and 400 are not");

console.log("\n--- GET /u/4/durations, the documented body ---\n");

// Verbatim from the reference. The 1-hour entry is OnTheHour, the 1-DAY entry
// is {days:1, hours:0} and StartOfDay -- the two traps in one response.
const DOC_DURATIONS = {
  model: "KL1060C2",
  durations: [
    { duration_id: 1, duration: { days: 0, hours: 1 },
      mode: { name: "NetCode", sub_mode: "Standard" },
      rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "OnTheHour" } },
    { duration_id: 25, duration: { days: 1, hours: 0 },
      mode: { name: "NetCode", sub_mode: "Standard" },
      rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "StartOfDay" } },
  ],
};

// Exercise the real parser through the real export, by standing the fetch up.
const realFetch = globalThis.fetch;
globalThis.fetch = async () => new Response(JSON.stringify(DOC_DURATIONS), {
  status: 200, headers: { "content-type": "application/json" },
});
process.env.CODELOCKS_API_KEY = "contract-check-not-a-real-key";
const parsed = await getDurations("6b9f5f6e-1234-4bfa-9a70-2f4a9c1d8e55");
globalThis.fetch = realFetch;
delete process.env.CODELOCKS_API_KEY;

check("duration_id survives as the id",
  parsed.map(d => d.id).join(",") === "1,25",
  `ids: ${parsed.map(d => d.id).join(", ")}`);

// The one that mattered. days*24 + hours, not `r.hours`, which is absent.
check("a one-day duration is 24 hours, not zero",
  parsed[1].hours === 24,
  `{days:1, hours:0} -> ${parsed[1].hours}h  (was null before this was fixed)`);

check("a one-hour duration is one hour",
  parsed[0].hours === 1,
  `{days:0, hours:1} -> ${parsed[0].hours}h`);

check("the start-time rule is carried, not dropped",
  parsed[0].restrictedStartTime === "OnTheHour" && parsed[1].restrictedStartTime === "StartOfDay",
  `${parsed[0].restrictedStartTime} / ${parsed[1].restrictedStartTime}`);

check("apply_dst and convert_to_utc are read as 'Yes'/'No' strings",
  parsed[0].applyDst === true && parsed[0].convertToUtc === false,
  "apply_dst Yes -> true, convert_to_utc No -> false");

check("sub_mode is kept verbatim",
  parsed[0].subMode === "Standard",
  `mode.sub_mode = ${parsed[0].subMode}`);

// There is no multi_use field anywhere in the API. Requiring proof of
// multi-use rejects every real duration; excluding named single-use does not.
check("no duration in the documented body is treated as single-use",
  parsed.every(d => d.multiUse),
  "both Standard entries are usable");

check("a sub_mode that names one-time IS excluded",
  !(await (async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      model: "KL1060C2",
      durations: [{ duration_id: 9, duration: { days: 0, hours: 1 },
        mode: { name: "NetCode", sub_mode: "OneTime" },
        rules: { apply_dst: "Yes", convert_to_utc: "No", restricted_start_time: "OnTheHour" } }],
    }), { status: 200, headers: { "content-type": "application/json" } });
    process.env.CODELOCKS_API_KEY = "contract-check-not-a-real-key";
    const r = await getDurations("x");
    globalThis.fetch = realFetch;
    delete process.env.CODELOCKS_API_KEY;
    return r[0].multiUse;
  })()),
  "sub_mode OneTime -> multiUse false");

// Comments stripped first: the fix for this deliberately leaves behind a note
// naming the fields that do not exist, and a checker that cannot tell a
// comment from code would fail on the explanation of its own rule.
const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
check("the client reads no field the API does not publish",
  !/multi_use|r\.hours|\br\.id\b/.test(code),
  `multi_use, r.hours and r.id are absent from ${code.split("\n").length} lines of code`);

console.log("\n--- start times must satisfy the duration's own rule ---\n");

const at2358 = parseLockTime("2026-12-25 23:58");
check("OnTheHour rounds down to the hour",
  formatStart(startForRule(at2358, "OnTheHour")) === "2026-12-25 23:00",
  formatStart(startForRule(at2358, "OnTheHour")));

check("StartOfDay rounds down to midnight",
  formatStart(startForRule(at2358, "StartOfDay")) === "2026-12-25 00:00",
  formatStart(startForRule(at2358, "StartOfDay")));

check("an unrecognised rule falls back to the hour",
  formatStart(startForRule(at2358, "SomethingNew")) === "2026-12-25 23:00"
  && formatStart(startForRule(at2358, null)) === "2026-12-25 23:00",
  "the top of the hour satisfies every rule published for this model");

check("the start never moves forward",
  startForRule(at2358, "OnTheHour") <= at2358 && startForRule(at2358, "StartOfDay") <= at2358,
  "a code that is not valid yet is worse than a shorter window");

check("the booking flow asks for a rule-aware start",
  /startForRule\(new Date\(\), duration\.restrictedStartTime\)/.test(service),
  "issueNetCode receives a start the chosen duration will accept");

console.log("\n--- a window is judged on what is left of it ---\n");

const day = parsed[1];                        // 24h, StartOfDay
check("a StartOfDay day asked for at 23:58 has about an hour left",
  Math.round(usableHours(at2358, day)) === 0 || usableHours(at2358, day) < 1,
  `${usableHours(at2358, day).toFixed(2)}h remaining, not 24`);

const at0100 = parseLockTime("2026-12-25 01:00");
check("the same duration asked for at 01:00 has most of the day left",
  Math.round(usableHours(at0100, day)) === 23,
  `${usableHours(at0100, day).toFixed(2)}h remaining`);

check("the booking flow ranks on remaining hours",
  /usableHours\(now, d\) >= WINDOW_HOURS/.test(service)
  && !/\(d\.hours \?\? 0\) >= WINDOW_HOURS/.test(service),
  "nominal length is no longer what is compared");

console.log("\n--- the two endpoints that disagree about a timecode ---\n");

// GET /u/4/init returns ten digits; POST /u/4/locks wants twelve.
check("init's ten-digit timecode is widened for Add Lock",
  toImportTimeCode("2502061413") === "202502061413",
  "2502061413 -> 202502061413");

check("a twelve-digit timecode passes through",
  toImportTimeCode("202502061413") === "202502061413",
  "already YYYYMMDDHHMM");

check("the slashed form is accepted too",
  toImportTimeCode("2025/02/06/14:13") === "202502061413",
  "YYYY/MM/DD/HH:mm -> YYYYMMDDHHMM");

check("anything else is refused rather than guessed",
  toImportTimeCode("12345") === null && toImportTimeCode(null) === null,
  "a lock accepts initialisation once; a wrong guess costs a factory reset");

console.log("\n--- the nested init response ---\n");

check("init reads model.* and init.*, not the top level",
  /body\?\.init \?\?/.test(src) && /body\?\.model \?\?/.test(src)
  && /init\.init_seq/.test(src) && !/body\?\.init_sequence/.test(src),
  "init.init_seq / init.time_code / model.net_code_length");

console.log("\n--- wall-clock round trips, including both switchovers ---\n");

for (const [when, note] of [
  ["2026-12-25 14:00", "EST"],
  ["2026-07-15 14:00", "EDT"],
  ["2026-03-08 03:00", "clocks forward"],
  ["2026-11-01 01:00", "clocks back"],
  ["2026-08-14 14:00", "the reference's own example"],
]) {
  const d = parseLockTime(when);
  check(`${when} survives the round trip (${note})`,
    d != null && formatStart(d) === when,
    d ? `-> ${d.toISOString()}` : "unparseable");
}

check("a malformed time is null, never a confident wrong answer",
  parseLockTime("nonsense") === null && parseLockTime(undefined) === null,
  "the caller falls back to its own arithmetic");

check("the granted window is preferred over our arithmetic",
  /parseLockTime\(body\?\.valid_from\)/.test(src) && /parseLockTime\(body\?\.expires_on\)/.test(src),
  "valid_from / expires_on from the API win; ours are the fallback");

check("the support reference is the request id, not an invented field",
  /res\.headers\.get\("x-request-id"\)/.test(src) && !/body\?\.reference/.test(src),
  "X-Request-Id is what Codelocks Support traces");

console.log("\n--- registering locks we own ourselves ---\n");

check("numeric_id is validated as six digits before the call",
  /\^\\d\{6\}\$/.test(src),
  "leading zeros are significant, so it travels as a string");

check("the timezone sent is the one the banks are set to",
  LOCK_TIMEZONE === "America/Toronto" && /timezone: LOCK_TIMEZONE/.test(src),
  LOCK_TIMEZONE);

check("the netcode permission is checkable before a credit is spent",
  /canNetCode/.test(src) && /permissions\.includes\("netcode"\)/.test(src),
  "GET /u/4/locks reports permissions per grant");

console.log(fails ? `\n${fails} FAILED` : "\nAll Codelocks contract checks passed.");
process.exit(fails ? 1 : 0);
