-- Locker programme, round two. Scoped on a 25-minute call with the owner,
-- 24 Dec 2026, the morning the first locks arrived:
--
--   "in homepage locker drop off option then the location where we have
--    lockers — for now the 1st will be live then 5-6 locations and there
--    coming soon ... inside of each the timings of that, like he has talked
--    to a mall which is till 8, some would be 24 hours ... he would attach
--    the QR link direct to the locker drop off ... there are 6 in each ...
--    if the weight is above 20lbs or if he brought a blanket assign him the
--    upper bigger locker ... at last of the booking page an option to upload
--    the image of the locker where he dropped the clothes, proof in case he
--    claims of stealing ... after uploading the image only the codelock will
--    be generated"
--
-- PURELY ADDITIVE, like 2026-12-15. Six nullable columns on locker_sites, one
-- new table, one storage bucket. No existing row is read or rewritten. With
-- no announced site and no uploaded photo the whole thing is inert.

-- ── 1. Opening hours ────────────────────────────────────────────────────────
-- The owner's first concrete example was a mall that locks its doors at 8pm.
-- That is not a detail: a resident who drives over at 9pm because the website
-- implied a 24-hour service and finds the shutter down has had the single
-- worst experience this product can produce, and it is entirely preventable
-- with one line on a page.
--
-- Stored as plain `time`, not timestamptz, and read as LOCAL TIME AT THE SITE.
-- Every site is in Ontario, so that is America/Toronto; the app converts with
-- an explicit timeZone rather than the server's, because Vercel runs in UTC
-- and a naive new Date() would tell a Brampton resident the lobby shuts at
-- 3pm. See lockerHours() in lib/lockers.ts.
--
-- Three states, deliberately distinguishable:
--   open_24h = true                  -> "Open 24 hours"
--   opens/closes set                 -> "7:00 am – 8:00 pm"
--   both null, open_24h false        -> hours unknown; show hours_note or
--                                       nothing at all. NEVER guess, and never
--                                       default to 24h: the failure mode of a
--                                       wrong guess is one-directional.
alter table locker_sites
  add column if not exists open_24h       boolean not null default false,
  add column if not exists access_opens   time,
  add column if not exists access_closes  time,
  add column if not exists hours_note     text;

-- A closing time before the opening time means the bank is reachable past
-- midnight (a lobby open 6am–1am). That is legitimate and the app handles it,
-- but equal times are not: they would render as a zero-length window and read
-- as "never open". Caught here rather than in six places in the UI.
alter table locker_sites drop constraint if exists locker_sites_hours_sane;
alter table locker_sites add constraint locker_sites_hours_sane check (
  (access_opens is null and access_closes is null)
  or (access_opens is not null and access_closes is not null
      and access_opens <> access_closes)
);

-- A 24-hour bank with a window set is a contradiction, and whichever the UI
-- chose to believe would be wrong half the time.
alter table locker_sites drop constraint if exists locker_sites_24h_has_no_window;
alter table locker_sites add constraint locker_sites_24h_has_no_window check (
  not open_24h or (access_opens is null and access_closes is null)
);

-- ── 2. "Coming soon" ────────────────────────────────────────────────────────
-- The owner wants the first bank live and the next few listed as coming soon.
-- That is a THIRD state, and conflating it with either of the two we have
-- would break something real:
--
--   active = true                    live, bookable, doors countable
--   active = false, announce = true  listed publicly as coming soon, NOT
--                                    bookable - no door, no code, no order
--   active = false, announce = false being fitted; staff-only, as today
--
-- `active` keeps its exact current meaning, so every booking path, the
-- allocator and the $40-waiver logic are untouched. Only the directory and
-- the RLS read policy learn about `announce`.
alter table locker_sites
  add column if not exists announce        boolean not null default false,
  add column if not exists expected_live_on date;

-- A live site is live; announcing it as well would print "coming soon" on a
-- bank people are already using.
alter table locker_sites drop constraint if exists locker_sites_announce_not_live;
alter table locker_sites add constraint locker_sites_announce_not_live check (
  not (active and announce)
);

create index if not exists locker_sites_announced_idx
  on locker_sites (announce) where announce;

-- Public read now covers announced sites too. Still no compartment, code or
-- event row is readable with the anon key — an announced site has no doors
-- worth reading anyway, and a live one's door states are served through the
-- service role in /api/lockers.
drop policy if exists locker_sites_public_read on locker_sites;
create policy locker_sites_public_read on locker_sites
  for select using (active or announce);

-- ── 3. Drop-off proof photos ────────────────────────────────────────────────
-- "proof in case he claims of stealing or smth".
--
-- A separate table rather than a column on orders, for two reasons. An order
-- can legitimately have more than one photo — one of the bag at booking, one
-- of the closed door after the drop-off, and later one of the clean laundry
-- going back in — and because this is evidence, nothing here is ever updated
-- or deleted by the app. Rows are append-only; `storage_path` points at a
-- private bucket no browser can read.
--
-- WHY THE PHOTO IS NOT THE ORDER'S PROOF ON ITS OWN. It proves what the
-- customer photographed, at a time we recorded, not what went into the door.
-- It is strong evidence and it is not a verdict, and the Terms say so in those
-- words rather than implying the camera settles disputes.
create table if not exists locker_proof_photos (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid references orders(id) on delete cascade,
  compartment_id uuid references locker_compartments(id) on delete set null,
  purpose        text not null default 'dropoff'
                 check (purpose in ('dropoff', 'collected', 'returned')),
  storage_path   text not null unique,
  content_type   text not null,
  bytes          int  not null,
  -- 'customer' or a staff email. Not the customer's own address: this table
  -- is queried by scripts and support, and it needs no second copy of a
  -- contact detail that already lives on the order.
  uploaded_by    text not null default 'customer',
  created_at     timestamptz not null default now()
);

create index if not exists locker_proof_photos_order_idx
  on locker_proof_photos (order_id, created_at desc);

alter table locker_proof_photos enable row level security;
-- No permissive policy, exactly like locker_codes: reached only through server
-- routes on the service role. A photo of the inside of someone's laundry
-- locker is not anon-readable.

-- ── 4. The bucket ───────────────────────────────────────────────────────────
-- Private. Public would be a URL anyone can guess their way around, holding
-- photographs taken inside residential lobbies. Staff view them through a
-- signed URL minted server-side behind the admin check.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'locker-proof', 'locker-proof', false, 8388608,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
