// Add and configure locker banks without opening the SQL editor.
//
//   node scripts/locker-site.mjs list
//   node scripts/locker-site.mjs add --slug shoppers-queen --building "Shoppers Drug Mart, Queen St" \
//        --address "123 Queen St E, Brampton, ON L6W 2B4" --city Brampton --kind retail \
//        --opens 07:00 --closes 20:00 --doors 6
//   node scripts/locker-site.mjs hours --slug shoppers-queen --24h
//   node scripts/locker-site.mjs hours --slug shoppers-queen --opens 07:00 --closes 20:00
//   node scripts/locker-site.mjs announce --slug shoppers-queen --expected 2027-02-01
//   node scripts/locker-site.mjs activate --slug shoppers-queen
//   node scripts/locker-site.mjs deactivate --slug shoppers-queen
//
// WHY THIS EXISTS
//
// Everything about a bank -- its address, its hours, whether it is live --
// lives in the database so that switching a building on needs no deploy. That
// was the right call and it left a gap: the only way to USE it was to hand-
// write SQL against production. The person who needs to add a mall at 9pm on
// a Tuesday should not be doing that, and a typo in an UPDATE with a missing
// WHERE clause is how you switch off every bank at once.
//
// Reads and writes rows through PostgREST with the service role. It cannot
// create tables -- apply supabase/2026-12-24-locker-hours-and-proof.sql in the
// Supabase SQL editor first -- and it deliberately cannot delete anything.
//
// IT WILL NOT ACTIVATE A BANK WHOSE LOCKS ARE NOT INITIALISED. `activate`
// checks every door for a dev_access_right_uuid and refuses otherwise,
// because a live bank with an uninitialised lock takes a real booking, spends
// a credit, and hands a customer a code that opens nothing.

import fs from "node:fs";
import path from "node:path";

// ── env ─────────────────────────────────────────────────────────────────────
const envPath = path.join(process.cwd(), ".env.local");
if (!fs.existsSync(envPath)) {
  console.error("No .env.local found. Run this from the project root.");
  process.exit(1);
}
const env = Object.fromEntries(
  fs.readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .filter(l => l && !l.trimStart().startsWith("#") && l.includes("="))
    .map(l => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
    }),
);
const URL_BASE = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_BASE || !KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be in .env.local");
  process.exit(1);
}

async function rest(pathAndQuery, init = {}) {
  const res = await fetch(`${URL_BASE}/rest/v1/${pathAndQuery}`, {
    ...init,
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!res.ok) {
    const msg = body?.message ?? text ?? res.statusText;
    if (body?.code === "42703" || body?.code === "42P01") {
      throw new Error(
        `${msg}\n\n  The migration has not been applied. Run\n` +
        `  supabase/2026-12-24-locker-hours-and-proof.sql in the Supabase SQL editor first.`,
      );
    }
    throw new Error(msg);
  }
  return body;
}

// ── args ────────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const command = argv[0];
const flags = {};
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (!a.startsWith("--")) continue;
  const key = a.slice(2);
  const next = argv[i + 1];
  if (next === undefined || next.startsWith("--")) flags[key] = true;
  else { flags[key] = next; i++; }
}

const need = (name) => {
  const v = flags[name];
  if (typeof v !== "string" || !v.trim()) {
    console.error(`--${name} is required`);
    process.exit(1);
  }
  return v.trim();
};

const TIME_RE = /^([01]?\d|2[0-3]):[0-5]\d$/;
function validTime(label, v) {
  if (!TIME_RE.test(v)) {
    console.error(`--${label} must look like 07:00 or 20:30 (24-hour). Got "${v}".`);
    process.exit(1);
  }
  return v.length === 4 ? `0${v}` : v;
}

/**
 * Hours, validated the same way the database constraint does.
 *
 * Checked here as well as in Postgres on purpose: the constraint gives a
 * message about a check named locker_sites_hours_sane, which tells the person
 * typing this nothing. An equal open and close is the one that matters --
 * it renders as a zero-length window and reads on the page as "never open".
 */
function hoursPatch() {
  if (flags["24h"]) return { open_24h: true, access_opens: null, access_closes: null };
  if (flags.opens || flags.closes) {
    const opens = validTime("opens", need("opens"));
    const closes = validTime("closes", need("closes"));
    if (opens === closes) {
      console.error("--opens and --closes are the same, which would show as never open. Use --24h instead.");
      process.exit(1);
    }
    return { open_24h: false, access_opens: opens, access_closes: closes };
  }
  return null;
}

function describeHours(s) {
  if (s.open_24h) return "24 hours";
  if (s.access_opens && s.access_closes) return `${s.access_opens.slice(0, 5)}–${s.access_closes.slice(0, 5)}`;
  return s.hours_note || "hours not set";
}

async function findSite(slug) {
  const rows = await rest(`locker_sites?slug=eq.${encodeURIComponent(slug)}&select=*`);
  if (!rows?.length) {
    console.error(`No bank with slug "${slug}". Run \`node scripts/locker-site.mjs list\`.`);
    process.exit(1);
  }
  return rows[0];
}

// ── commands ────────────────────────────────────────────────────────────────
const commands = {
  async list() {
    const sites = await rest("locker_sites?select=*&order=city,building");
    if (!sites.length) return console.log("No locker banks yet.");

    const doors = await rest("locker_compartments?select=site_id,label,state,dev_access_right_uuid");
    for (const s of sites) {
      const mine = doors.filter(d => d.site_id === s.id);
      const free = mine.filter(d => d.state === "free").length;
      const uninitialised = mine.filter(d => !d.dev_access_right_uuid).length;
      const state = s.active ? "LIVE" : s.announce ? "coming soon" : "setup (staff only)";
      console.log(
        `\n  ${s.building}\n` +
        `    slug      ${s.slug}\n` +
        `    where     ${s.address}, ${s.city} (${s.kind})\n` +
        `    state     ${state}${s.expected_live_on ? ` — expected ${s.expected_live_on}` : ""}\n` +
        `    hours     ${describeHours(s)}\n` +
        `    doors     ${mine.length} (${free} free)` +
        (uninitialised ? `  ** ${uninitialised} lock(s) NOT initialised **` : "") +
        `\n    minimum   ${s.waive_minimum ? "waived" : "applies"}`,
      );
    }
    console.log("");
  },

  async add() {
    const slug = need("slug").toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(slug)) {
      console.error("--slug must be lowercase letters, numbers and hyphens (it is printed on the lobby sign).");
      process.exit(1);
    }
    const kind = (flags.kind ?? "residential").toString();
    if (!["residential", "retail"].includes(kind)) {
      console.error('--kind must be "residential" or "retail".');
      process.exit(1);
    }

    const row = {
      slug,
      building: need("building"),
      address: need("address"),
      city: need("city"),
      kind,
      // Retail hosts have NOT been promised the no-minimum deal the building
      // managers were. Defaulting a store to "waived" would give away the
      // floor on a deal nobody signed, so it is opt-in with --no-minimum.
      waive_minimum: kind === "residential" ? true : flags["no-minimum"] === true,
      access_note: typeof flags.note === "string" ? flags.note : null,
      active: false,
      announce: flags.announce === true,
      expected_live_on: typeof flags.expected === "string" ? flags.expected : null,
      hours_note: typeof flags["hours-note"] === "string" ? flags["hours-note"] : null,
      ...(hoursPatch() ?? {}),
    };

    const [site] = await rest("locker_sites", { method: "POST", body: JSON.stringify(row) });
    console.log(`Added ${site.building} (${site.slug}) — not live yet.`);

    const doors = Number(flags.doors ?? 0);
    if (doors > 0) {
      // The cabinet in the owner's photo: tall bays above, cubbies below.
      // Two thirds tall, because the sizing rule sends anything bulky, heavy,
      // dry-cleaned or pressed to a tall one, which is most orders.
      const hanging = Math.ceil((doors * 2) / 3);
      const rows = [];
      for (let i = 1; i <= hanging; i++) {
        rows.push({ site_id: site.id, label: `H-${String(i).padStart(2, "0")}`, kind: "hanging" });
      }
      for (let i = 1; i <= doors - hanging; i++) {
        rows.push({ site_id: site.id, label: `B-${String(i).padStart(2, "0")}`, kind: "bag" });
      }
      await rest("locker_compartments", { method: "POST", body: JSON.stringify(rows) });
      console.log(`  ${hanging} hanging + ${doors - hanging} bag doors created, all free.`);
      console.log(`  Record each lock's dev_access_right_uuid, time_code and random_id at install.`);
    }
    console.log(`  Preview it at /lockers/${site.slug} while signed in as staff.`);
  },

  async hours() {
    const slug = need("slug");
    const patch = hoursPatch();
    const note = typeof flags["hours-note"] === "string" ? { hours_note: flags["hours-note"] } : null;
    if (!patch && !note) {
      console.error("Give --24h, or --opens and --closes, or --hours-note.");
      process.exit(1);
    }
    const [site] = await rest(`locker_sites?slug=eq.${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ ...(patch ?? {}), ...(note ?? {}), updated_at: new Date().toISOString() }),
    });
    if (!site) { console.error(`No bank with slug "${slug}".`); process.exit(1); }
    console.log(`${site.building}: hours are now ${describeHours(site)}.`);
  },

  async announce() {
    const slug = need("slug");
    const site = await findSite(slug);
    if (site.active) {
      console.error(`${site.building} is already live. "Coming soon" on a bank people are using would be wrong.`);
      process.exit(1);
    }
    const [updated] = await rest(`locker_sites?slug=eq.${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify({
        announce: flags.off !== true,
        expected_live_on: typeof flags.expected === "string" ? flags.expected : site.expected_live_on,
        updated_at: new Date().toISOString(),
      }),
    });
    console.log(updated.announce
      ? `${updated.building} is now listed publicly as coming soon${updated.expected_live_on ? ` (${updated.expected_live_on})` : ""}.`
      : `${updated.building} is no longer listed. Staff only again.`);
  },

  async activate() {
    const slug = need("slug");
    const site = await findSite(slug);
    const doors = await rest(
      `locker_compartments?site_id=eq.${site.id}&select=label,dev_access_right_uuid,random_id,time_code`,
    );

    if (!doors.length) {
      console.error(`${site.building} has no doors. Add them before switching it on.`);
      process.exit(1);
    }

    // The check that matters. A live bank with an uninitialised lock accepts
    // a real booking, spends a Codelocks credit and hands a resident a code
    // that opens nothing -- and she is standing in her lobby holding a bag.
    // The columns cannot be recovered later either: a lock accepts
    // initialisation once, and redoing it means a factory reset on a door in
    // a lobby. So this refuses rather than warns.
    const bad = doors.filter(d => !d.dev_access_right_uuid || !d.random_id || !d.time_code);
    if (bad.length && flags.force !== true) {
      console.error(
        `Refusing to switch on ${site.building}.\n\n` +
        `  ${bad.length} of ${doors.length} locks are not initialised:\n` +
        bad.map(d => `    ${d.label}  ` + [
          !d.dev_access_right_uuid && "no dev_access_right_uuid",
          !d.time_code && "no time_code",
          !d.random_id && "no random_id",
        ].filter(Boolean).join(", ")).join("\n") +
        `\n\n  A live door with no access right takes a booking, spends a credit and\n` +
        `  gives the customer a code that opens nothing. Initialise the locks and\n` +
        `  record the three values against each door first.\n\n` +
        `  Only if you know what you are doing: --force`,
      );
      process.exit(1);
    }
    if (bad.length) console.warn(`WARNING: forcing on with ${bad.length} uninitialised lock(s).`);

    const [updated] = await rest(`locker_sites?slug=eq.${encodeURIComponent(slug)}`, {
      method: "PATCH",
      // announce and active are mutually exclusive in the schema; clearing it
      // here means "activate" works on a bank that was listed as coming soon
      // without the caller having to remember to un-announce it first.
      body: JSON.stringify({ active: true, announce: false, updated_at: new Date().toISOString() }),
    });
    console.log(`${updated.building} is LIVE. It is now on /lockers and the homepage.`);
    console.log(`  Sign link: https://starexlaundrydryclean.ca/l/${updated.slug}`);
  },

  async deactivate() {
    const slug = need("slug");
    const [updated] = await rest(`locker_sites?slug=eq.${encodeURIComponent(slug)}`, {
      method: "PATCH",
      body: JSON.stringify({ active: false, updated_at: new Date().toISOString() }),
    });
    if (!updated) { console.error(`No bank with slug "${slug}".`); process.exit(1); }
    console.log(`${updated.building} is off. Customers no longer see it; staff still can.`);
    console.log(`  Orders already in its lockers are untouched — check /admin/run.`);
  },
};

const run = commands[command];
if (!run) {
  console.log(
    "Usage:\n" +
    "  node scripts/locker-site.mjs list\n" +
    "  node scripts/locker-site.mjs add        --slug <s> --building <b> --address <a> --city <c>\n" +
    "                                          [--kind residential|retail] [--doors 6] [--note <n>]\n" +
    "                                          [--24h | --opens 07:00 --closes 20:00] [--announce]\n" +
    "  node scripts/locker-site.mjs hours      --slug <s> (--24h | --opens HH:MM --closes HH:MM | --hours-note <n>)\n" +
    "  node scripts/locker-site.mjs announce   --slug <s> [--expected YYYY-MM-DD] [--off]\n" +
    "  node scripts/locker-site.mjs activate   --slug <s>\n" +
    "  node scripts/locker-site.mjs deactivate --slug <s>\n",
  );
  process.exit(command ? 1 : 0);
}

run().catch(err => {
  console.error(`\n${err.message}\n`);
  process.exit(1);
});
