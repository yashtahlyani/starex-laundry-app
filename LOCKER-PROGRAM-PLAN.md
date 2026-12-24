# Starex Locker Programme — automated build plan

Rewritten 12 Dec 2026 after reading the Codelocks KL1000 G3 NetCode manual,
the NetCode FAQ, the Connect API wrapper and the API Terms of Service.

**Revised 14 Dec 2026** against the live Connect API v4 documentation in the
Codelocks developer portal, read a few hours before the scoping call. That
pass corrected one thing this plan had badly wrong (daylight saving, see
§6.6), found one install-blocking security setting it had missed
(`random_id`, §6.4), and replaced the guessed API shape in §7 with the real
endpoints. Sections carrying a `14 Dec` note are the changed ones.

**Call held 14 Dec, software built 15 Dec.** The two Tier 1 blockers came back
in our favour — one API key covers every lock, and multi-use durations exist
— so the 2-credits-per-order model stands and the data model is simpler than
either branch we had planned for. §12 records what was answered and what the
site now does.

**Decision taken by the owner: full automation via the Codelocks Developer
Programme.** No driver types a code, no staff member invents one, no code is
read out over the phone. The system generates every code and sends it. This
plan is built around that and does not re-argue it.

One thing that cannot be designed away, so it is stated once at the top:
**the lock has no wiring and no radio, so it can never tell us anything.**
It cannot report that a door opened. Full automation therefore means *zero
human-entered codes and zero human compartment choice* — the error classes
that actually cost money — plus exactly one tap from the driver to say
"loaded". That tap is the floor. Everything else is automatic.

---

## 1. What the research changed

Four findings reshaped the design. Each is sourced from Codelocks' own
documentation, not inference.

**NetCode Public mode means one code does both jobs.** In NetCode Public
(Program 21·3) the door sits unlocked, a NetCode locks it, and re-entering
*the same* NetCode opens it. So on the return leg the driver locks the door
with the customer's code and the customer opens it with the same code. **One
credit covers both.** That is why the cost is 2 credits per order and not 3 —
Sushil's number is exactly right.

**Program 15 kills stale codes automatically.** "New NetCode Blocks Previous":
when a valid NetCode is entered and then another is entered, the first is
blocked *regardless of its own validity period*. This removes the worst
problem in the whole design — an old customer's code still opening a
compartment that has been re-let. The firmware handles it. Turn it on.

**Duration is free.** One credit is one generated NetCode, whether it lasts
one hour or seven days. There is no reason to issue a tight window, and
every reason not to: a customer who arrives twenty minutes late must not
find a dead code.

**The API Terms of Service forbid scheduled requests.** Licensees must make
"only on-demand, human originated, requests… no use of automated or
scheduled requests". Our design complies — a customer clicking *Book* and a
driver tapping *Loaded* are both human-originated — but it rules out a whole
category of implementation. **No cron job may pre-generate tomorrow's codes.**
Design accordingly, and do not let anyone "optimise" it later into a nightly
batch.

### What the live API documentation then changed (14 Dec)

Reading the actual v4 endpoints moved three more things, one of them a
correction to the paragraph above's neighbours rather than to the four
findings themselves.

**Daylight saving is handled by the platform, not by us.** This plan
previously led its risk register with DST and costed it at a fleet-wide
field operation twice a year. That was wrong. The lock is initialised with a
timezone, is held on that zone's *standard* time permanently, and the API
applies the seasonal shift at generation. Full reasoning and the evidence in
§6.6.

**`random_id` is a security requirement, not an option.** Locks that share a
timecode accept each other's NetCodes. Six locks in a bank, initialised the
same afternoon, would do exactly that — a code for B-01 opening H-03. It can
only be set at initialisation, and initialisation happens once. §6.4.

**Duration is an id from a per-lock catalogue, not a number of hours.** The
"duration is free, so round up generously" rule survives, but the mechanism
is different and the rounding has to happen in our code against the chosen
duration's `restricted_start_time` rule. It also means the 2-credits-per-order
arithmetic now rests on one unverified assumption — that a multi-use duration
exists for this model at our window. §6.5.

---

## 2. Hardware — the decision that cannot be undone

Order the **KL1000 G3 NetCode**. Not the standard G3, not the KL1200.

| | US list | 6-door bank | Key override | NetCode |
|---|---|---|---|---|
| KL1000 G3 (standard) | ~$143 | ~$858 | yes | **no** |
| **KL1000 G3 NetCode** | **$156.60** | **$939.60** | **yes** | **yes** |
| KL1200 NetCode | $214.75 | $1,288.50 | **no** | yes |

NetCode is a different part number, not a setting. A standard G3 can never
become one — the only remedy is buying six replacement locks.

**Do not buy the KL1200**, which David offered as the NetCode option. The
G3 NetCode does NetCode *and* keeps the mechanical key override the KL1200
drops, and it needs one fewer hole in the glass. The manual also confirms
the G3 has the same PP3 (9V) battery override David credited to the KL1200
— so the G3 gives us both escape routes, the KL1200 only one.

Confirmed specs: 2×AAA, 100,000 operations, **0 °C – 55 °C**, **IP55 only
with the gasket fitted**, NetCodes are 7 digits, user codes 4, Master and
Sub-Master 8, Technician 6.

Also order, because they are separate line items: **rubber gaskets** (6 per
bank — without them the IP55 rating does not apply) and the **override key**.

---

## 3. The glass — get this wrong and the cabinet is scrap

**Toughened glass cannot be drilled after tempering.** Holes must be cut
while the glass is annealed, before the furnace. Drilling a finished pane
does not chip it; it destroys the whole sheet.

David's note about 6mm/¼" and 16mm/⅝" holes is not a question about our
drill. It is a specification the **cabinet manufacturer** needs *before they
order glass*. Send them his installation template and get written
confirmation that holes are cut pre-temper. If they answer "we'll drill on
site", stop the order.

**Orientation must be fixed before initialisation, not just before
installation.** Horizontal mounting needs a different keypad and must be
specified when ordering. Worse, the manual warns: *"If NetCode is enabled
prior to changing the keypad orientation, the lock will require
reinitialisation after the orientation has been changed."* Our doors are
tall and narrow, so **vertical** — but confirm it on the purchase order.

Consider **frosted or tinted glass on the bag compartments**. Clear glass on
the hanging section is what makes the render look premium. Clear glass on a
bag of someone's dirty laundry does the opposite, and it tells a passer-by
exactly which boxes are worth opening.

---

## 4. How a day works, fully automated

The bank is 6 doors: `H-01…H-03` hanging (glass, dry cleaning) and
`B-01…B-03` bag (solid, wash & fold).

**Capacity, corrected 15 Dec.** A door is occupied only while laundry is
physically inside it — not for the whole 24–48h cycle — because the driver
releases it the moment he takes the bag, and the return leg claims whichever
door is free *then*. So a bank does not carry `compartments / 2` orders a day,
as this plan and `lib/lockers.ts` both previously said. It carries roughly one
order per door per visit, and the real ceiling is **drop-offs between
collection runs**: with one visit a day and three bag doors, three wash & fold
drop-offs plus three dry cleaning ones. A second visit doubles it again
without buying a single lock.

That is worth more than it sounds. It is the difference between a 6-door bank
serving a 40-unit building and needing a 12-door one.

| # | Actor | What happens | Credit |
|---|---|---|---|
| 1 | Resident | Scans QR → books. System allocates `B-02`, calls the API, WhatsApps a 7-digit NetCode | **1** |
| 2 | Resident | Enters code at `B-02` → door locks | — |
| 3 | Lock | Red LED flashes every 5s — driver sees which doors are loaded | — |
| 4 | Driver | Enters **Sub-Master**: door opens *and* the code is cleared. Takes bag, leaves door open = free | free |
| 5 | Starex | Cleans | — |
| 6 | Driver | Taps **"loaded H-01"** in the admin app → API call → code appears on his phone | **1** |
| 7 | Driver | Types that code at `H-01` → door locks. Same code auto-WhatsApps to the resident | — |
| 8 | Resident | Enters code → opens → takes laundry → door stays open = free | — |

**Two credits per order. $0.52 USD ≈ $0.73 CAD — 1.2% of our $58.84 average
order.** The driver's opens cost nothing because the Sub-Master lives on the
lock — no API call, no code, no credit.

### Which code the driver carries — Sub-Master, not Master

The owner's instruction on 15 Dec was "the driver opens using the master code
or the technician code". Both would work. **Give him the Sub-Master (Program
04), and keep the Master for the owner.** The lock offers four levels and they
are not interchangeable:

| Code | Digits | Who | Can it reprogram the lock? |
|---|---|---|---|
| Master | 8 | Owner only | **Yes** — everything, including wiping NetCode setup |
| Sub-Master | 8 | The driver | No. Opens any door, nothing else |
| Technician | 6 | A fitter, temporarily | No |
| NetCode | 7 | The customer, one leg | No |

The Sub-Master opens every door in the bank, which is the entire job, and
cannot change a setting. The Master can re-enter Program 20 and reinitialise a
lock — and initialisation is accepted once, so a driver who mistypes at the
wrong moment could take a door out of service until it is factory reset and
re-fitted. There is no upside to handing that around, and a driver leaves one
day.

**The Sub-Master is not in this codebase and must never be.** Not in the
database, not in an environment variable, not in a log. It lives on the lock
and in the driver's head. A master-level code in a table is a master key to
every door in every building Starex operates, sitting in something that gets
exported to CSV.

Both codes must be **Standard (Multi-use)**, not single-use: the pickup code
is used twice, once by the driver to lock and once by the resident to open.
Issuing single-use there would lock the resident out of her own laundry.

The driver never chooses a compartment — the system assigns it. He never
invents or transcribes a code — his phone shows it. The only human input in
the entire cycle is one tap at step 6, and that tap exists solely because
the lock cannot speak.

### Do not use Codelocks' SMS gateway

One credit is one generated NetCode **or one SMS**. Sending through
Codelocks would double the per-order cost to 4 credits. We already have
WhatsApp through Twilio, and the customer already gets every other
notification there. Generate the code via the API, deliver it ourselves.

---

## 5. Exact lock configuration

Set once per lock, at the bench or on the door, before it carries laundry.

### Initialisation comes from the API — never hand-type Program 20 (14 Dec)

The platform generates the Program 20 sequence. Do not compose it by hand:

```
GET /u/4/init?model=KL1060C2&timezone=America/Toronto&random_id=true
```

It returns a sequence of the form
`#[MASTERCODE]-20-[YYMMDD]-[HHMM]-[RANDOMID]--`, for example
`#11335577-20-250206-1413-339462--`, which the installer types at the keypad.

Three consequences, all install-blocking:

1. **Entering the sequence sets the lock's clock.** It must be fetched *at
   the lock*, not the night before. A sequence typed an hour after it was
   generated leaves the clock an hour out, and then every NetCode that lock
   ever receives is an hour out with it.
2. **A lock accepts initialisation once.** Getting the timezone or the random
   ID wrong means a factory reset, on a door, in a lobby. There is no second
   attempt.
3. **Record `time_code`, `random_id` and the model against the compartment
   immediately.** The documentation says in terms that NetCodes cannot be
   generated for a lock without them. Nothing else in the system knows them.

Make the install checklist refuse to mark a compartment live until those
three fields are in the database. A lock on a wall with no recorded
`random_id` is a lock that has to come off the wall.

### The rest, at the keypad

| Program | Setting | Why |
|---|---|---|
| `01` | Change Master Code from factory | The default is printed in the public manual |
| `04` | Set Sub-Master (driver) | He never needs the Master |
| `20` | NetCode + clock + Lock ID | **From `/u/4/init` above.** Required before any NetCode works |
| `21·3` | **NetCode Public** | Door idle-open; one code locks and unlocks |
| `14·001` | Standard NetCode types only | We never use rental modes; disable them |
| `15·1` | **New NetCode blocks previous** | Auto-kills stale codes. The single most important setting |
| `08·01` | Locked LED on (default) | How the driver sees which doors are loaded |
| `10·00` | **Auto-unlock OFF** | Deliberate: never pop a door of clean laundry open unattended in a lobby |
| `87` | Battery check | Record the reading per lock at every service visit |

Then fetch and store that lock's duration catalogue
(`/u/4/durations?dev_access_right_uuid=…`, free of credits) so booking never
has to guess which windows the lock will accept. See §6.5.

---

## 6. The things that will actually bite

**Reordered 14 Dec.** Daylight saving led this list and has dropped to a
confirmation, because the platform solves it. Two findings from the live API
documentation took its place, and one of them — `random_id` — is the most
consequential thing on the page, because it cannot be fixed after install.

### 6.1 A zero credit balance is a total outage

Credits are pay-as-you-go on a card. If the balance hits zero, the API stops
issuing codes — which means **no resident in any building can drop off or
collect.** On a Sunday evening that is the whole service down for want of a
top-up.

Required, not optional:
- `GET /u/4/balance` sits on the utility plane and **costs no credits**, so
  it can be called on every admin page load. Store the reading and **alarm
  loudly below a week of cover** — to WhatsApp, the same way notification
  health is already surfaced.
- Ask David whether **auto top-up** exists. If it does, turn it on.
- Hold a documented fallback: the driver's Sub-Master opens any door, and
  the Codelocks Connect app on his phone can generate a code by hand. Write
  that on a card in the van. It is the only thing standing between an API
  outage and a resident with no laundry.

### 6.2 The Terms of Service forbid automated requests

> "their application… makes only on-demand, human originated, requests to
> the API and that no use of automated or scheduled requests is made"

Our flow complies — a booking click and a driver tap are both human. But
this rules out the obvious engineering shortcuts, permanently:

- No cron job pre-generating codes before a pickup window.
- No retry loop hammering a failed call.
- No pre-warming, batching, or "generate tomorrow's codes overnight".

Write this into the code as a comment where the API client lives, because
it is exactly the kind of constraint a future optimisation quietly breaks.

Note the one safe exception: the **utility plane** (`/u/4/…`) has its own
quota and does not spend credits, so balance and duration reads are cheap.
The restriction is about automated *requests*, though, not about credits —
so an admin page may call them on load, but nothing may poll them on a timer.

Two more clauses worth knowing. Codelocks may **terminate access at sole
discretion with no notice** where usage "adversely affects the service".
And the ToS says in terms that the products' "primary purpose… is for access
control rather than security" — relevant wording to have read before the
insurance conversation about a building's lobby.

### 6.3 The lock is blind, so the driver's tap is load-bearing

No open is ever reported. The system cannot know a resident dropped off, and
cannot know a door is empty. One consequence has to be built, not hoped for:
**a compartment board in the admin app** — six tiles per site, tapped by the
driver. Nothing in the current admin does this.

Add a nightly reconciliation that flags any compartment whose codes have all
expired and which nobody has touched in 24 hours. A board nobody updates
decays into a bank where the software thinks every door is free and every
resident finds them locked.

One loose thread from the 14 Dec read: the developer portal's permission
model includes an **`audit` permission**. On a lock with no wiring and no
radio it is not obvious what that could return — most likely an audit trail
pulled over the keypad or by a service tool, not remotely. If it *can* be
read remotely, it changes this section completely, so it is worth a question.
Do not design for it until the answer is in.

### 6.4 `random_id` — without it, one building's code opens another's door

New on 14 Dec, and the most important line in the API documentation:

> Without it, locks sharing a timecode will accept each other's NetCodes.

Read that against what we are actually building. A bank is six locks fitted
on the same afternoon, initialised one after another, in one timezone. With
no random ID they share a timecode, and sharing a timecode means **a code
issued for B-01 opens H-03.** A resident collecting her dry cleaning opens
the wrong door and finds someone else's bag — or takes it. Across two
buildings initialised in the same week, a Mississauga code opens a Brampton
door.

So: pass `random_id=true` on **every** `/u/4/init` call, store the returned
value against the compartment, and have the install checklist refuse a lock
with no random ID recorded. It cannot be added afterwards without a factory
reset, which is why this belongs on the installer's card and not only in a
document.

### 6.5 Duration is an id from a catalogue, not a number of hours

We had assumed the call was "14:00, for 10 hours". It is not.
`GET /u/4/durations?dev_access_right_uuid=…` returns the durations *that
lock* permits, each with an id, and the NetCode call takes the id:

```
GET /n/4/{dev_access_right_uuid}/netcode?start=2026-12-15 14:00&duration=<id>
```

Each duration carries `restricted_start_time` rules — `OnTheHour`,
`StartOfDay` — and they are **enforced at generation, not rounded for us**.
Ask for 14:58 against an `OnTheHour` duration and the call is rejected with
`C7121 start_not_permitted`. The old instruction to "round up generously"
was right in spirit and wrong in mechanism: the rounding happens in our
code, before the call, against the chosen duration's rule.

Two things follow:

- **Fetch the catalogue per lock at install and store it.** It is on the
  utility plane, so it costs no credits. Never hardcode a duration id.
- **The multi-use question is answered, and the answer is yes.** Codelocks
  confirmed on 14 Dec that NetCodes come in single-use, multi-use and
  duration-based variants. Two credits an order therefore stands: one
  multi-use code locks the return compartment when the driver loads it and
  opens it again when the resident arrives. `LockerService.pickDuration()`
  still fails loudly rather than silently falling back to single-use, because
  a code that works once and strands her on collection is the failure that
  would be hardest to diagnose from a support call.

### 6.6 Daylight saving — solved by the platform, confirm it anyway

**Correction.** An earlier version of this plan called daylight saving the
single biggest risk in the programme, on the strength of the manual's flat
"DST is not supported", and costed the mitigation at fifty site visits twice
a year. That was wrong, and the error was reading a sentence about the
*lock* as a sentence about the *service*. The live v4 documentation shows
the platform handles it:

- Initialisation takes a timezone — `/u/4/init?…&timezone=America/Toronto`.
  The lock is set to that zone's **standard** time, and daylight saving is
  never applied to the lock's own clock. That is what the manual meant.
- Every entry in the duration catalogue carries `rules.apply_dst: "Yes"`.
  The seasonal shift is applied by the API at generation, against the lock's
  stored zone.
- The NetCode response reports `lock.dst_enabled`, so it can be asserted per
  lock rather than trusted.

The lock runs on standard time forever; the service does the arithmetic. The
UTC workaround is unnecessary and should not be built. What is left is
small: **assert `lock.dst_enabled` at install, and make a test booking
either side of each March and November switch.** Ask David to confirm the
behaviour across a boundary and whether anything at all is required from us
at the switch — as a confirmation, not as a blocker.

---

## 7. Software architecture

### Entry points

**`/l/<slug>`** — the QR target. Short deliberately: fewer characters makes
a sparser, more forgiving QR on a scuffed lobby sign. Resolves the site and
goes straight to booking. She is standing in front of the bank; there is
nothing to choose. Keep `/book?locker=<slug>` working as an alias — it is in
the building deck and may already be printed.

**`/lockers`** — the public directory Sushil asked for: every live site by
city, with address, access note ("lobby, left of the mailboxes") and live
door availability. Also the SEO asset nobody in this market has built.

Two host types, because the brief says apartments **and** stores:
`residential` (suite number collected, minimum waived) and `retail` (walk-in,
and the minimum may *not* be waived — a condo deal and a shop deal are
different deals). Make it a per-site flag rather than an assumption.

### The API client (rewritten 14 Dec against the live v4 docs)

```ts
// lib/codelocks.ts
// TERMS OF SERVICE: every call here must originate from a human action in
// the same request — a customer booking, or a driver tapping "loaded".
// Scheduled or batched generation breaches the Codelocks API ToS. §6.2
//
// Two planes, two quotas, one base host:
//   https://api-connect.codelocks.io/n/4/…   NetCode  — spends credits
//   https://api-connect.codelocks.io/u/4/…   Utility  — separate quota, free
// Auth: `x-api-key` header, per organisation. Server-side only — never in a
// client bundle, never logged. Codelocks ask that support requests quote
// only the first or last few characters of the key.

export interface NetCode {
  code: string;            // KL1060C2 returns 7 digits, no prefix
  validFrom: Date;
  validUntil: Date;
  ref: string;
  dstEnabled: boolean;     // assert this at install — §6.6
}

/** Spends one credit. Human-originated calls only. */
export async function issueNetCode(opts: {
  accessRightUuid: string; // dev_access_right_uuid — this is how a lock is addressed
  start: Date;             // must satisfy the duration's restricted_start_time
  durationId: string;      // from the per-lock catalogue — not a count of hours
}): Promise<NetCode>;
// GET /n/4/{dev_access_right_uuid}/netcode?start=YYYY-MM-DD hh:mm&duration=<id>

// Utility plane — no credits. Safe on an admin page load; still not on a timer.
export async function whoami(): Promise<Org>;                 // GET /u/4/whoami
export async function durations(uuid: string): Promise<Duration[]>;
                                       // GET /u/4/durations?dev_access_right_uuid=…
export async function balance(): Promise<number>;             // GET /u/4/balance
export async function ping(): Promise<boolean>;               // GET /u/4/ping (no auth)
export async function initSequence(opts: {                    // GET /u/4/init
  model: "KL1060C2";
  timezone: "America/Toronto";
  randomId: true;                                             // never false — §6.4
}): Promise<{ sequence: string; timeCode: string; randomId: string }>;
```

**Addressing is by `dev_access_right_uuid`, not by lock id.** A lock is
reached through a grant, and grants are issued with a `developer_share_key`.

**Answered 14 Dec: one API key covers every lock we are granted**, across every
building, rather than a key per site or per category. This is the good
outcome — it means the key is a single server-side secret in one environment
variable, and the per-lock identity lives in `locker_compartments` next to the
door it belongs to. Adding a building adds rows, not credentials. Had it gone
the other way we would have needed per-site key storage and a rotation story
before the second building.

**Identical parameters return the same code, and regenerating does not
invalidate an earlier one — but every generation still spends a credit.**
That single sentence is the entire argument for the `locker_codes` table
below: a customer who has lost her WhatsApp message gets the **stored** code
resent, never a regenerated one. Build the resend path in the same commit as
the issue path, or support will quietly double the credit bill.

### Allocation must be race-safe

Two residents booking the same bank in the same second must not be handed
the same door. One statement, not read-then-write:

```sql
update locker_compartments set state = 'awaiting_dropoff', order_id = $3
where id = (
  select id from locker_compartments
  where site_id = $1 and kind = $2 and state = 'free'
  order by label limit 1
  for update skip locked
)
returning *;
```

`for update skip locked` is the whole trick. Note there is no `locked_until`
guard here — **Program 15 makes it unnecessary**, which is worth a comment in
the migration so nobody re-adds it.

### Schema

Written against the live `public.orders` (`id uuid`, `code text`). The
Phase-1 locker sketch in `supabase/schema.sql` is in the file marked **do not
run** and does not match the live database.

```sql
create table public.locker_sites (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  building text not null,
  address text not null,
  city text not null,
  kind text not null default 'residential',   -- residential | retail
  waive_minimum boolean not null default true,
  access_note text,
  lat numeric, lng numeric,
  active boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.locker_compartments (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.locker_sites(id) on delete cascade,
  label text not null,                        -- 'H-01', 'B-02'
  kind text not null,                         -- hanging | bag
  state text not null default 'free',         -- free | awaiting_dropoff | holds_dirty | awaiting_pickup | out_of_service
  order_id uuid references public.orders(id) on delete set null,
  -- Codelocks identity. All four are set at install and cannot be recovered
  -- later: a lock accepts initialisation once. See section 5.
  dev_access_right_uuid text,                 -- how the API addresses this lock
  time_code text,                             -- from /u/4/init
  random_id text,                             -- from /u/4/init; see section 6.4
  lock_model text default 'KL1060C2',
  duration_id text,                           -- chosen from this lock's catalogue
  battery_checked_at date,
  battery_level text,
  unique (site_id, label)
);

create table public.locker_codes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  compartment_id uuid not null references public.locker_compartments(id),
  purpose text not null,          -- dropoff | pickup
  code_hash text not null,        -- never store the digits
  code_last2 text,                -- support: "the one ending 47"
  valid_from timestamptz not null,
  valid_until timestamptz not null,
  netcode_ref text,               -- Codelocks reference, for billing reconciliation
  credits_used int not null default 1,
  created_at timestamptz not null default now()
);

create table public.locker_events (
  id uuid primary key default gen_random_uuid(),
  compartment_id uuid not null references public.locker_compartments(id),
  order_id uuid references public.orders(id) on delete set null,
  event text not null,            -- assigned | code_issued | collected | returned | marked_free | override
  actor text not null,            -- 'system' | staff email
  detail text,
  created_at timestamptz not null default now()
);

alter table public.orders
  add column if not exists locker_site_id uuid references public.locker_sites(id),
  add column if not exists locker_compartment_id uuid references public.locker_compartments(id);
```

Three choices worth defending:

- **`code_hash`, never the digits.** We only ever need to verify, and
  `code_last2` answers "which code do you mean?" on a support call. Live
  locker PINs sitting in a table we query from scripts is a bad trade for
  nothing.
- **`netcode_ref` and `credits_used`.** Pay-as-you-go billing with no local
  record of what the credits bought is how a $0.26 line item becomes a
  monthly mystery. This is also how we detect double-charging — and since
  regenerating an identical code costs a credit while returning the same
  digits, double-charging is a real failure mode, not a theoretical one.
- **`random_id` is not optional and not recoverable.** It is in the
  compartment row rather than a config file because the install checklist
  reads it: a compartment with a null `random_id` must not be able to go
  live. §6.4 is why.
- **Retire the `[LOCKER]` notes marker.** `lib/lockers.ts` currently flags
  locker orders by writing `[LOCKER]` into `orders.notes`, and says plainly
  why that is unsafe: staff edit notes, and deleting the marker silently
  restores the $40 floor for a resident promised none. Derive the waiver
  from `locker_site_id is not null` instead — one source of truth.

### WhatsApp — the longest-lead software item

`lib/notifications.ts` cannot send free-form WhatsApp; every
business-initiated message needs a Meta-approved Content Template (Twilio
rejects the rest with error 63016). Two new ones are required:

- `locker_dropoff` — name, order code, building, compartment, code, valid until
- `locker_ready` — same shape, for collection

Submit both as **Utility**. They are free to submit and the queue is the
longest lead time in the plan — **submit the day a pilot building is agreed,
not the day we need them.** Wiring is two entries in `WHATSAPP_TEMPLATES`,
two env vars, and the existing `dispatchWhatsApp()`. The seam is already there.

> Housekeeping: that map's comment points at `supabase/whatsapp-templates`
> for the submitted wording. **That directory does not exist** — the approved
> wording of our eight live templates is recorded nowhere. Worth fixing while
> adding two more.

---

## 8. Costs

| Item | USD | Notes |
|---|---|---|
| Developer Programme fee | **$505.34** | one-time, by invitation after a scoping meeting |
| Credits, pay-as-you-go | $0.26 each | 2 per order = **$0.52 ≈ $0.73 CAD** |
| Bundle: API 100 | $22.05/mo | $0.2205/req |
| Bundle: API 300 | $66.15/mo | $0.2205/req — same unit rate as API 100 |
| Bundle: API 600 | $117.60/mo | $0.196/req |
| 6× KL1000 G3 NetCode | $939.60 | plus gaskets, override key, duty, shipping |

**Stay on pay-as-you-go, as Sushil said.** The cheapest bundle only beats it
above **43 locker orders a month** ($22.05 ÷ $0.26 = 85 requests); we run
about 18 orders a month across the entire business. Note also that the 100
and 300 bundles carry an identical unit rate — only the 600 tier is genuinely
cheaper, and that is far beyond our horizon.

Canadian pricing is the open item: every figure above is USD list.
teproconnect.com was quoting around $241 CAD per lock; Aartech (aartech.ca)
and KM Thomas are the other Canadian routes. Ask David to quote direct.

---

## 9. Build order

**Phase 0 — this week.** Book Monday. Confirm the SKU already shipping.
Send the template to the cabinet maker with the pre-temper instruction.
Confirm vertical orientation on the PO. Add gaskets and override keys.

**Phase 1 — one lock on a desk.** Initialise in the Connect Portal, apply
the §5 configuration, and run the §4 cycle ten times: Sub-Master clearing a
code, Program 15 blocking a previous code, a flat battery opened with the
key, a flat battery opened with a PP3, three wrong codes. Photograph the LED
behaviour for the driver's one-pager. **Do not start the 14-day trial until
this rig is ready** — the clock is too short to spend on unboxing.

**Phase 2 — the website.** Schema above; `locker_sites` replaces the
hardcoded array; `/l/<slug>`; `/lockers`; race-safe allocator; compartment
board; `lib/codelocks.ts`; credit-balance alarm; retire the `[LOCKER]`
marker. Submit the two WhatsApp templates on day one of this phase.

**Phase 3 — one pilot building, one bank.** Real residents. Watch three
numbers: doors used per day against the 3-drop-off ceiling, the share of
visits where the driver actually updates the board, and credits consumed per
completed order — if it is not exactly 2.0, something is issuing codes we
did not intend.

**Phase 4 — scale.** Only once Phase 3 has run a full month, including at
least one battery change and one deliberate API-outage drill.

---

## 10. Monday 14 Dec — the questions, in priority order

**Reordered 14 Dec**, after reading the live API documentation. Four of the
original questions answered themselves in the docs and have dropped out or
shrunk to confirmations; three new ones are now the most valuable things to
ask.

**Treat this as the scoping meeting, not a Q&A.** The API Terms of Service
say access to the Developer Programme "is via invitation **after an initial
project scoping meeting**". This call is the gate. Lead with a crisp
description of the project — multi-site laundry lockers, two codes per
order, NetCode Public, our own WhatsApp delivery — and the questions land as
a team that has done the reading.

**The call is today, Monday 14 Dec, 1:00 pm ET — 11:30 pm IST** — on the
Teams link in David's email.

### Tier 1 — answers that change what we build

> **Answered on the call, 14 Dec.** Questions 1 and 2 — the two that decided
> the data model and the cost model — both came back the way we needed:
> **one API key covers multiple locks**, and **multi-use NetCodes exist**
> alongside single-use and duration-based ones. The software built on 15 Dec
> assumes both. The rest of this list stands.

1. **Whose organisation owns the locks, and whose holds the API key?** The
   API addresses a lock by `dev_access_right_uuid`, and grants are issued
   with a `developer_share_key`. Walk us through that for our shape: Starex
   owns and installs the locks across several buildings, and one application
   operates all of them. One organisation with many access rights, or one
   per building? What happens to the grants when a building is added, or
   when a host leaves? *(This is now the single most valuable answer on the
   list — it decides the shape of the data model.)*
2. **Is there a multi-use duration for `KL1060C2` long enough to cover
   drop-off through collection?** Our 2-credits-per-order model needs one
   code that locks the return compartment when the driver loads it and opens
   it when the customer arrives, possibly a day later. If the catalogue only
   offers single-use at that window, we are at 3 credits an order. What is
   actually in the duration catalogue for this model?
3. **Confirm the per-order credit count.** Our reading: in NetCode Public
   (21·3) the same NetCode locks and unlocks, so the driver locks the return
   compartment with the customer's code and she opens it with the same one —
   one credit, used twice. Right?
4. **Is there auto top-up on credits, and a low-balance webhook?** A zero
   balance is a total service outage in every building at once. If there is
   no auto top-up, what is the fastest manual route?
5. **Which exact SKU is shipping to us** — standard G3 or G3 NetCode? We are
   standardising on the G3 NetCode for the key override.
6. **Does Program 15 behave as documented across customers?** We intend to
   rely on "new NetCode blocks previous" to retire a previous resident's code
   when the next one is used on that compartment. Any caveats?

### Tier 2 — commercial

7. Is the **$505.34 developer fee** per company or per site, and does it
   still apply on a monthly bundle rather than credits?
8. **When does the 14-day trial clock start** — on application or on first
   API call? We want the test rig built before it starts. *(Related: the
   application form warns it cannot be edited or viewed once submitted, so
   we have deliberately not submitted it yet.)*
9. **Canadian pricing and lead time** on the KL1000 G3 NetCode, rubber
   gaskets and override keys — his figures are USD list.
10. **Rate limits** on both planes, and what counts as "a level of usage that
    adversely affects the service" in the termination clause.

### Tier 3 — operational, and confirmations

11. **What can the `audit` permission actually return** on a lock with no
    wiring and no radio? If openings can be read at all, even by a service
    tool on site, it changes how much we lean on the driver's tap. *(§6.3)*
12. **Daylight saving — confirm.** Our reading of the docs: the lock is held
    on the initialised zone's standard time, each duration carries
    `apply_dst`, and the API applies the shift at generation, with
    `lock.dst_enabled` reported back. Confirm that holds across the March
    and November boundaries, and that nothing is required from us at the
    switch. *(Down from Tier 1 — see §6.6.)*
13. **Initialisation is once per lock — confirm.** Our reading is that
    redoing it needs a factory reset, so timezone and `random_id` have to be
    right the first time. Is there any supported way to re-initialise a
    fitted lock without pulling it off the door?
14. **Temperature**: rated 0 °C–55 °C. Confirm, and ask what the failure mode
    looks like below zero — refused opens, or a dead clock that breaks every
    NetCode? *(Our pilot lobby is heated, so this governs which future sites
    we can accept, not this one.)*
15. **Battery life in practice** at roughly 10 operations a day per door, and
    whether low battery can be read remotely or only at the keypad.
16. Confirm the **15-minute grace period** at each end of a NetCode window,
    and how it is requested through the API.
17. **Sandbox or test locks** — can we exercise the API against a test
    access right before real hardware is on a wall?

---

## 11. What we still need from everyone else

**Settled (Sushil, 12 Dec 2026)**
- **Lobby is heated.** The 0 °C floor is satisfied, so the site is viable
  and no cold-weather redesign is needed. Still ask David question 10 — what
  failure looks like below zero — because it governs which *future* sites we
  can accept, not this one.
- **Certificate of Insurance is done.** The last commercial blocker from the
  presentation is cleared. Worth keeping in view that the Codelocks ToS
  describes the products' primary purpose as "access control rather than
  security", so the COI is what carries the risk, not the lock.

**Still needed from Sushil**
- Confirm **6 doors per bank** (3 hanging + 3 bag) as the standard build.
- For **retail hosts**: does the no-minimum promise apply in stores too, or
  only in residential buildings?
- Which building is the pilot, and is its demand mostly dry cleaning
  (hanging) or wash & fold (bag)? That changes the compartment mix we order.

**From the cabinet manufacturer**
- Written confirmation that lock holes are cut **before** toughening.
- Glass finish on the bag compartments: clear, frosted or tinted.
- Confirmation that door thickness is within the lock's range.

**Carried over, unrelated to lockers but due**
- `scripts/send-campaign.mjs` still carries the Black Friday subject and
  body, and `app/api/unsubscribe/route.ts` files every opt-out under the
  hardcoded campaign id `black-friday-2026`. This will bite the first time
  we email a building's residents.

---

## 12. What was built, 15 Dec 2026

The whole resident journey, the driver's board, and both notification legs.
Verified against the live database with a 23-check harness covering the full
two-credit cycle, including a race test — three simultaneous claims on one free
door produced exactly one winner and two refusals, never a duplicate.

### The cycle as built

| # | Actor | What happens | Credit |
|---|---|---|---|
| 1 | Resident | Scans QR → `/l/<slug>` → sees free doors → books | — |
| 2 | System | Claims a door, issues a NetCode, sends it by **WhatsApp and email**, shows it on screen | **1** |
| 3 | Resident | Types the code at her door → **it locks** | — |
| 4 | Driver | Opens with the **Sub-Master**, takes the bag, taps *I have the bag* → **door returns to the pool** | free |
| 5 | Starex | Cleans. The order holds no door at all during this | — |
| 6 | Driver | Taps *Put laundry in a locker* → claims whichever door is free now, code appears on his phone | **1** |
| 7 | Driver | Types it at that door → locks. She is sent the **door number and code** | — |
| 8 | Resident | Types it → opens → takes her laundry → driver taps *collected* | — |

Step 4 is the one that changed on 15 Dec, and it changed the product: her
original door is gone the moment the bag is, so step 7 is usually a **different
door**. Every message about collection therefore names the locker as well as
the code, and the copy warns her it may have moved. Assuming otherwise sends
her pulling at a stranger's laundry.

### Files

| File | What it does |
|---|---|
| `lib/codelocks.ts` | Connect API v4 — both planes, duration catalogue, init sequence, faithful stub when no key |
| `lib/lockerCrypto.ts` | AES-256-GCM for codes at rest, so resend can read them back |
| `lib/repositories/locker.repository.ts` | Queries, the compare-and-swap allocator, the run-board join |
| `lib/services/locker.service.ts` | The five lifecycle steps; which ones spend money and which do not |
| `supabase/2026-12-15-locker-banks.sql` | Four tables, two nullable columns on `orders`. **Applied 15 Dec** |
| `supabase/whatsapp-templates/README.md` | The approved wording, which previously existed nowhere |
| `app/api/lockers/…` | Public availability, one site's doors, the driver's board, the four order actions, door overrides |
| `app/l/[slug]` | The short QR target |
| `app/lockers`, `app/lockers/[slug]` | Directory and building page with the live door grid |
| `app/admin/run` + `components/LockerRunBoard.tsx` | The driver's board |
| `components/LockerEntry.tsx` | Homepage entry; renders nothing until a site is active |
| `app/order/page.tsx` | Her door and code on the tracking page, read from storage |

### Decisions that went against the obvious choice

- **Codes are encrypted, not hashed.** A hash is the reflex and it is wrong:
  "resend my code" will be the commonest support request, and regenerating
  returns the *same digits* while spending another credit. Hashing would have
  turned every support call into a charge with no symptom until the statement.
- **The door is released at collection, not at delivery.** Doubles capacity.
- **A failed code never fails the booking.** The address recorded is the
  building and suite, so a driver can still reach her door.
- **Every occupied door has a *Free it* button.** The lock cannot report
  anything, so the board will drift; one that cannot be corrected by the person
  standing in front of it decays into a bank where the software thinks every
  door is busy.
- **The homepage entry hides itself** until a building is active.

### Built on 15 Dec, after the first cut

**The nightly reconciliation of §6.3.** `GET /api/cron/locker-reconcile`,
scheduled daily at 09:00 UTC in `vercel.json` (04:00 Toronto in winter, 05:00
in summer — before the first pickup round either way). It reports three
things: doors busy for more than 24 hours, doors marked busy with no order
attached, and customers whose code has expired while their door still waits
on them. Findings go to `ADMIN_NOTIFICATION_EMAIL`; a clean night sends
nothing, because a nightly "all fine" email trains the owner to delete it
unread and then the one that matters goes with it.

Two deliberate constraints on it:

- **It never calls Codelocks.** The licence forbids automated or scheduled
  requests (§6.2) and this runs on a timer, so neither the locks nor the
  credit balance are read from it.
- **It never frees a door.** Opening one that a customer has in fact filled
  would hand her clothes to a stranger, which is far worse than a door idle
  for a day. It reports; a person decides.

It also refuses to run without `CRON_SECRET` rather than serving open, since
the response names which doors hold someone's laundry.

**The low-credit alarm.** Raised from the two paths a person starts — a
booking that spends a credit, and the driver opening the run board — rather
than from a timer, for the licence reason above. Below 20 credits the owner
gets an email saying how many orders are left (balance ÷ 2) and that at zero
no code can be issued in any building. Deduplicated to once per 12 hours
through a `low_credit_warning` row in `locker_events`, so a busy morning does
not send six identical warnings. It goes by email, not WhatsApp: the Twilio
templates are customer templates and an owner alert would need its own
submission and approval, which is a week of lead time for something email
already does today.

### Built on 24 Dec 2026 — the morning the locks arrived

Scoped on a 25-minute call with the owner. Five things, in his order.

| Asked for | Built |
|---|---|
| "in homepage locker drop off option" | Already there; it now also appears while banks are only *coming soon*, with a different heading and no booking CTA — a button that books nothing is worse than no button |
| "the location where we have lockers ... 1st live then 5-6 and there coming soon" | Third site state `announce`. `active` keeps its exact meaning, so the allocator, the booking path and the $40 waiver are untouched |
| "inside of each the timings ... a mall which is till 8, some 24 hours" | Per-site hours, read as **local Toronto time**, with a live Open now / Closed now badge |
| "there are 6 in each ... above 20lbs or a blanket, assign the upper bigger locker" | `preferredCompartment()` — bulky item, ≥20 lb, large order, or pressed garments take the tall bay |
| "upload the image ... after uploading only the codelock will be generated" | Required photo, checked before the order row is written |

#### Two decisions worth knowing about

**The photo asks for the bag, not the door.** The instruction was a photo "of
the locker where he has dropped clothes". That photo cannot exist at the point
the picker is on screen: the code is what opens the door, so she has not been
to the bank and there is nothing to photograph. Gating the code on it would
gate it on nothing. It asks for the bag instead — what she can photograph now,
and what is actually in dispute later ("you said you sent four shirts").
The photo of the closed door is stronger evidence and is **not built**;
`locker_proof_photos.purpose` already carries `collected` and `returned` so it
can be added without a migration.

**Hours show nothing when unknown.** Never a guess, and never a default of
"24 hours". The failure runs one way: a resident who drives over at nine
because the page implied a 24-hour service, and finds the shutter down with
her laundry in the boot, has had the worst experience this product can produce.

#### New files

| File | What it does |
|---|---|
| `supabase/2026-12-24-locker-hours-and-proof.sql` | Hours, `announce`, `locker_proof_photos`, the private `locker-proof` bucket. **NOT YET APPLIED** |
| `lib/lockerProof.ts` | Bucket, size cap, magic-byte sniffing, and the one regex the upload route and the booking route must agree on |
| `app/api/lockers/proof/route.ts` | The upload. Unauthenticated by necessity — it runs before an order exists — so rate-limited, size-capped and sniffed |
| `app/api/lockers/proof/[orderCode]/route.ts` | Staff viewer, 10-minute signed URLs. Without it the photos are write-only |
| `components/LockerProofUpload.tsx` | The picker. Uploads on pick, not on submit |
| `scripts/locker-site.mjs` | Add a bank, set its hours, announce it, switch it on — without hand-writing SQL against production |
| `scripts/check-locker-sizing.mjs` | 65 checks: sizing, hours across time zones, path validation, upload sniffing |

#### Schema skew is handled

A Vercel deploy and a Supabase migration are two manual acts and cannot be
atomic. PostgREST fails the **whole query** on one unknown column, so without
care the deploy would have emptied the directory, 404'd every building page
and silently downgraded locker bookings to doorstep pickups until the SQL ran.
Site reads now try the wide shape and fall back to the narrow one on `42703`.
Verified against the live, un-migrated database.

### Still to build

- `/lockers` is not in the site navigation yet. Deliberate: it says "the first
  banks are going in now" until a building is live.
- The photo of the **closed door**, after drop-off. Schema is ready; no UI.
- Sushil has no screen for locker sites — `scripts/locker-site.mjs` is the
  interface. Fine for one bank, thin at six.

### To go live

1. **Apply `supabase/2026-12-24-locker-hours-and-proof.sql`.** Until it runs,
   the photo upload fails, and a locker booking cannot complete at all.
2. Set `CODELOCKS_API_KEY`, `LOCKER_CODE_SECRET` and `CRON_SECRET` (all three
   documented in `.env.example`). `CRON_SECRET` is still unset, so the nightly
   reconciliation returns 401 instead of running.
3. Add the building: `node scripts/locker-site.mjs add --slug … --doors 6`.
4. At install, record each lock's `dev_access_right_uuid`, `time_code` and
   `random_id`. `activate` **refuses** without them — a live door with no
   access right takes a booking, spends a credit, and hands a customer a code
   that opens nothing.
5. `node scripts/locker-site.mjs activate --slug …`
6. Submit the two WhatsApp templates. Approval is the longest lead time in the
   plan and costs nothing to start.

---

## Sources

All findings above are from Codelocks' own documentation, read 12 Dec 2026:

- KL1000 G3 NetCode — Programming and Operating Instructions (Codelocks
  support portal): Programs 12, 14, 15, 16, 20, 21; "DST is not supported";
  NetCode Public behaviour; keypad-rotation reinitialisation warning.
- NetCode FAQ (Codelocks support portal): code types and durations;
  on-the-hour minimum and the 15-minute grace period; "one credit is
  equivalent to one generated NetCode or SMS"; block-previous behaviour.
- Codelocks API Terms of Service: the human-originated-requests restriction,
  the termination clause, the liability disclaimer, and the statement that
  programme access follows a project scoping meeting.
- Codelocks Connect API wrapper (`drinkynet/codelocks-api`, MIT): auth as
  API key + Access Key; `lock(id).date().hour().duration().get()`;
  initialisation-sequence call; 32-character hex lock IDs.
- Codelocks NetCode locker-lock listing: US list prices for the G3 NetCode,
  KL1000 Classic NetCode and KL1200 NetCode.

Added 14 Dec 2026, from the **Connect API v4 documentation** in the Codelocks
developer portal (authenticated; read via the markdown export of each
endpoint page):

- `GET /u/4/init` — initialisation sequence generation; the `model`,
  `timezone` and `random_id` parameters; the
  `#[MASTERCODE]-20-[YYMMDD]-[HHMM]-[RANDOMID]--` format; "without it, locks
  sharing a timecode will accept each other's NetCodes"; initialisation sets
  the clock and is accepted once per lock.
- `GET /n/4/{dev_access_right_uuid}/netcode` — `start` and `duration`
  parameters; 7-digit codes with no prefix for `KL1060C2`; `lock.dst_enabled`
  in the response; identical parameters return the same code; regeneration
  does not invalidate a prior code but still spends a credit.
- `GET /u/4/durations` — the per-lock duration catalogue, duration ids,
  `restricted_start_time` (`OnTheHour`, `StartOfDay`) and
  `rules.apply_dst: "Yes"`; error `C7121 start_not_permitted`.
- `GET /u/4/whoami`, `GET /u/4/balance`, `GET /u/4/ping` — the utility plane
  and its separate quota; `ping` is unauthenticated.
- Developer portal access model: `x-api-key` per organisation,
  `dev_access_right_uuid` addressing, `developer_share_key` grants, and the
  permission set including `audit`.
