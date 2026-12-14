-- Smart locker banks (Codelocks KL1000 G3 NetCode), requested by the owner
-- 12 Dec 2026 and scoped with Codelocks on the 14th:
--
--   "they will fit in diff locations some in apartments some store so we have
--    to provide location wise where our locker is available ... they will scan
--    the qr it will redirect to website ... 2 codes for 1 delivery, 1 from
--    customer and when we drop off"
--
-- Replaces the hardcoded LOCKER_SITES array in lib/lockers.ts, which could say
-- which buildings exist but never which doors were free — and "which locker is
-- free" is the whole question a resident standing in the lobby is asking.
--
-- PURELY ADDITIVE. Three new tables plus two nullable columns on orders. No
-- existing row is read or rewritten, and with no active site the entire
-- feature is inert, so applying this changes nothing on the live site.
--
-- Full design: LOCKER-PROGRAM-PLAN.md §7. Journeys: LOCKER-UX-PLAN.md.

-- ── Sites ───────────────────────────────────────────────────────────────────
-- A building or store with a bank in it. `kind` matters commercially and not
-- just cosmetically: the no-minimum promise was made to residents of condo
-- buildings whose managers approved the bank, and a retail host is a different
-- deal that has not necessarily been given the same terms. Per-site flag
-- rather than an assumption about `kind`, so a store can be granted it
-- explicitly when a store is actually signed.
create table if not exists locker_sites (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique,               -- printed on the lobby sign: /l/<slug>
  building      text not null,
  address       text not null,
  city          text not null,
  kind          text not null default 'residential' -- residential | retail
                check (kind in ('residential', 'retail')),
  waive_minimum boolean not null default true,      -- the deck's promise, per site
  access_note   text,                               -- "lobby, left of the mailboxes"
  lat           numeric,
  lng           numeric,
  active        boolean not null default false,     -- off until the locks are fitted
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists locker_sites_active_idx on locker_sites (active) where active;

-- ── Compartments ────────────────────────────────────────────────────────────
-- One row per door. The four Codelocks identity columns are set at install and
-- CANNOT BE RECOVERED afterwards: a lock accepts initialisation exactly once,
-- and redoing it means a factory reset on a door in a lobby. The documentation
-- is explicit that NetCodes cannot be generated without them.
--
-- `random_id` especially. Codelocks: "Without it, locks sharing a timecode
-- will accept each other's NetCodes." Six locks fitted the same afternoon in
-- one timezone is precisely that case — a code issued for B-01 would open
-- H-03, and a resident would open the wrong door onto someone else's laundry.
-- The install checklist must refuse a compartment with a null random_id, which
-- is why it lives here and not in a config file.
create table if not exists locker_compartments (
  id                    uuid primary key default gen_random_uuid(),
  site_id               uuid not null references locker_sites(id) on delete cascade,
  label                 text not null,              -- "H-01" hanging, "B-03" bag
  kind                  text not null               -- hanging | bag
                        check (kind in ('hanging', 'bag')),
  state                 text not null default 'free'
                        check (state in ('free', 'awaiting_dropoff', 'holds_dirty',
                                         'awaiting_pickup', 'out_of_service')),
  order_id              uuid references orders(id) on delete set null,

  -- Codelocks identity. Captured at install; see the note above.
  dev_access_right_uuid text,                       -- how the API addresses this lock
  time_code             text,                       -- from GET /u/4/init
  random_id             text,                       -- from GET /u/4/init — see above
  lock_model            text default 'KL1060C2',
  duration_id           text,                       -- chosen from this lock's catalogue

  battery_checked_at    date,
  battery_level         text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (site_id, label)
);

-- The allocator's hot path: free doors of a given kind at a given site.
create index if not exists locker_compartments_available_idx
  on locker_compartments (site_id, kind, label) where state = 'free';
create index if not exists locker_compartments_order_idx
  on locker_compartments (order_id) where order_id is not null;

-- ── Codes ───────────────────────────────────────────────────────────────────
-- Two rows per order in the normal case: one for the resident's drop-off, one
-- issued when the driver loads the clean laundry back in.
--
-- WHY THE DIGITS ARE ENCRYPTED AND NOT HASHED. A hash would be the reflex, and
-- it is wrong here: the single most common support request will be "I lost the
-- message, send it again", and that has to be answerable from the database.
-- Regenerating instead returns the same digits but spends another credit, so a
-- hash would quietly turn every support call into a charge. Encrypted at rest
-- (AES-256-GCM, LOCKER_CODE_SECRET, see lib/lockerCrypto.ts) keeps live PINs
-- out of plain sight in a table that scripts query, while leaving resend free.
-- `code_last2` is kept in clear so support can say "the one ending 47" without
-- decrypting anything.
--
-- WHY netcode_ref AND credits_used. Credits are pay-as-you-go at ~$0.26 and
-- regenerating a code with identical parameters returns THE SAME DIGITS while
-- still spending a credit — so a well-meaning "resend" that calls the API
-- looks perfect and silently doubles the bill. There is no symptom until the
-- statement arrives. This table is what makes resend read from the database
-- instead, and what makes double-charging detectable.
create table if not exists locker_codes (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references orders(id) on delete cascade,
  compartment_id uuid not null references locker_compartments(id),
  purpose        text not null check (purpose in ('dropoff', 'pickup')),
  code_enc       text not null,                     -- AES-256-GCM, never the digits
  code_last2     text,                              -- "the one ending 47", in clear
  valid_from     timestamptz not null,
  valid_until    timestamptz not null,
  netcode_ref    text,                              -- Codelocks reference
  duration_id    text,
  credits_used   int not null default 1,
  is_stub        boolean not null default false,    -- issued without an API key
  created_at     timestamptz not null default now()
);

create index if not exists locker_codes_order_idx on locker_codes (order_id, purpose);

-- ── Events ──────────────────────────────────────────────────────────────────
-- The lock has no wiring and no radio, so it can never report that a door was
-- opened. This table is the only history that exists, and it is what the
-- nightly reconciliation reads to find compartments nobody has touched.
create table if not exists locker_events (
  id             uuid primary key default gen_random_uuid(),
  compartment_id uuid references locker_compartments(id) on delete cascade,
  site_id        uuid references locker_sites(id) on delete cascade,
  order_id       uuid references orders(id) on delete set null,
  event          text not null,                     -- assigned | code_issued | code_resent |
                                                    -- collected | returned | marked_free | override
  actor          text not null default 'system',    -- 'system' | 'customer' | staff email
  detail         text,
  created_at     timestamptz not null default now()
);

create index if not exists locker_events_compartment_idx
  on locker_events (compartment_id, created_at desc);

-- ── Orders ──────────────────────────────────────────────────────────────────
-- Retires the [LOCKER] notes marker as the source of truth. lib/lockers.ts
-- says plainly why that marker was unsafe: staff edit notes, and deleting the
-- marker silently restored the $40 floor for a resident who was promised none.
-- Derive the waiver from locker_site_id instead.
alter table orders
  add column if not exists locker_site_id        uuid references locker_sites(id),
  add column if not exists locker_compartment_id uuid references locker_compartments(id);

create index if not exists orders_locker_site_idx
  on orders (locker_site_id) where locker_site_id is not null;

-- ── RLS ─────────────────────────────────────────────────────────────────────
-- Everything here is reached through server routes using the service role,
-- which bypasses RLS. Enabling it with no permissive policy therefore changes
-- nothing for the app and denies the anon key outright — which matters,
-- because locker_codes rows describe which door is holding whose laundry.
alter table locker_sites        enable row level security;
alter table locker_compartments enable row level security;
alter table locker_codes        enable row level security;
alter table locker_events       enable row level security;

-- Sites are the one exception: /lockers is a public directory and an SEO
-- asset, so active sites are readable by anyone. No other table is.
drop policy if exists locker_sites_public_read on locker_sites;
create policy locker_sites_public_read on locker_sites
  for select using (active);
