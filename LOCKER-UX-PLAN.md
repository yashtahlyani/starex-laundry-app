# Starex Lockers — UI, user journeys and screen-by-screen changes

Companion to [LOCKER-PROGRAM-PLAN.md](LOCKER-PROGRAM-PLAN.md), which covers
hardware, the Codelocks API and commercials. This document is the product
spec: every journey, every screen, every failure state, and the exact files
that change.

Written against the code as it stands on 12 Dec 2026.

---

## 0. The one idea everything else follows from

**She is standing in front of the bank with a bag in her hand.**

Not browsing on a sofa. Not planning tomorrow. She scanned a QR thirty
seconds ago and she wants the door open. Every decision below comes from
that: the flow is shorter, there is no scheduling, and the confirmation
screen is not a receipt — it is **an instruction panel with a door number
and a code on it, large enough to read at arm's length in a badly lit
lobby.**

WhatsApp is the backup copy, not the delivery mechanism. A design that says
"check your WhatsApp for your code" fails the moment her phone is on roaming,
the template is pending Meta approval, or Twilio is slow. The code goes on
the screen she is already looking at.

### The counterintuitive bit the copy must get right

In NetCode Public the door sits **unlocked**. The code does not open it
first — **the code locks it**.

> Locker B-02 is unlocked. Open it, put your bag in, close the door, then
> type your code to lock it.

Get this wrong and every resident stands there typing a code at an open door
wondering why nothing happens. This is the single most important sentence in
the entire project.

The matching relief: a code only works on the lock it was issued for. If she
puts her bag in B-01 by mistake, her B-02 code simply will not lock B-01.
The hardware forces her to the right door. **So the door number must be as
large and as prominent as the code itself** — it turns a confusing failure
into an obvious one.

---

## 1. Journey A — Resident drops off (the main path)

### A1. The sign on the wall

Physical, above the bank. Not a design afterthought — it is the entry point
to the whole product.

```
┌─────────────────────────────────────────┐
│   Starex — Laundry / Dry Clean          │
│   SECURE · SELF-SERVICE · CONTACTLESS   │
│                                         │
│      ┌─────────────┐                    │
│      │             │   1. Scan & book   │
│      │   QR CODE   │   2. Get your code │
│      │             │   3. Load & lock   │
│      └─────────────┘                    │
│                                         │
│   starexlaundrydryclean.ca/l/peel-court │
│                                         │
│   No minimum order — even one shirt.    │
│   Questions? 437-607-7251               │
└─────────────────────────────────────────┘
```

Requirements, each for a reason:

- **QR at error-correction level H**, minimum 35mm. Lobby signage gets
  scuffed, and level H survives roughly 30% damage.
- **The URL printed in text underneath.** Some people will not scan a QR
  from a stranger's sign, and some phones will not. `/l/<slug>` is short
  enough to type — that is the whole reason for the short route.
- **Phone number**, because the first failure anyone hits needs a human.
- **No minimum**, because that is the promise in the building deck and it is
  the single line that converts.

### A2. `/l/peel-court` — the landing

Loads in under a second or she gives up. Server-rendered, no spinner.

```
┌──────────────────────────────────────┐
│  ← Starex                            │
│                                      │
│  Peel Court Condos                   │
│  Locker bank · lobby                 │
│                                      │
│  ┌────────────────────────────────┐  │
│  │ ● 3 of 3 lockers free          │  │
│  └────────────────────────────────┘  │
│                                      │
│  No minimum order. Even one shirt.   │
│  Pickup & delivery included.         │
│                                      │
│  We collect weekdays at 6pm.         │
│  Drop in before then and it goes     │
│  out today.                          │
│                                      │
│  [    Book a locker    ]             │
│                                      │
│  Not at the building?                │
│  Book a doorstep pickup instead →    │
└──────────────────────────────────────┘
```

The live door count is the honest bit. It is also the thing that prevents
the worst moment in the product — see §5.1.

**Collection time is shown, never asked.** She has no choice to make about
when we come, so presenting a date picker would be theatre.

### A3. Booking — four steps, not five

The scheduling step disappears for locker bookings.

| | Doorstep booking (today) | Locker booking (new) |
|---|---|---|
| 1 | Service | Service |
| 2 | Items / Weight | Items / Weight |
| 3 | **Schedule** — date + time window | *(removed)* |
| 4 | Details — name, email, phone, address | Details — name, email, phone, **suite** |
| 5 | Confirm | Confirm |

Removing Schedule is only possible because **NetCode duration is free** — one
credit buys an hour or seven days. So every drop-off code is issued valid
from the current hour until end of day, and it does not matter whether she
loads the locker now or after dinner. A question that has no consequence
should not be asked.

> **Implementation note (14 Dec).** "From the current hour" is not a free
> choice. The API takes a **duration id** from the lock's own catalogue, and
> each carries a `restricted_start_time` rule such as `OnTheHour`, enforced
> at generation — a request for 14:58 is rejected outright
> (`C7121 start_not_permitted`). So the booking handler rounds the start
> down to the hour itself before calling. This is invisible to her and must
> stay that way: she never sees a time, and a rounding error must never
> surface as an error message on the success screen. See §6.5 of the
> programme plan.

`stepsFor()` in [app/book/page.tsx](app/book/page.tsx#L62) already returns a
per-service step list — Car & Sofa Detailing skips the estimate step the
same way. This is a third branch in a function built for exactly this, not
a new mechanism.

The Details step already swaps the address field for *"Suite / unit number
at Peel Court Condos"* when `?locker=` is set
([app/book/page.tsx:715](app/book/page.tsx#L715)). That stays.

The existing **order size** field — added in November so staff could pick
"tall bay for big orders, cubby for small ones" — finally does the job it
was added for. It now feeds compartment allocation automatically instead of
being read by a person.

### A4. Confirm

Unchanged in structure, with the address row already showing the building.
One line added beneath the total:

> Your locker number and code appear on the next screen.

Small, but it stops her closing the tab at the moment of payment thinking
she is finished.

### A5. The success screen — the most important screen in the product

This is not the existing confirmation card with a tracking link. It is a
panel designed to be read while holding a laundry bag.

```
┌──────────────────────────────────────┐
│  ✓ Booked · STX-481002               │
│                                      │
│  ┌────────────────────────────────┐  │
│  │                                │  │
│  │   LOCKER                       │  │
│  │     B-02                       │  │
│  │                                │  │
│  │   YOUR CODE                    │  │
│  │   4 7 2 9 1 3 5                │  │
│  │                                │  │
│  │   Valid until 11:59pm tonight  │  │
│  └────────────────────────────────┘  │
│                                      │
│  1.  Locker B-02 is unlocked.        │
│      Open it.                        │
│  2.  Put your bag in and close       │
│      the door.                       │
│  3.  Type your code to lock it.      │
│                                      │
│  Need to open it again? Type the     │
│  same code.                          │
│                                      │
│  We've also sent this to WhatsApp.   │
│                                      │
│  [ Track this order ]                │
│  Code not working? Call 437-607-7251 │
└──────────────────────────────────────┘
```

Specifics that matter:

- **Door number above the code**, both oversized. She needs the door first.
- **Code spaced into digits** (`4 7 2 9 1 3 5`) — seven digits unspaced is a
  transcription error waiting to happen on a keypad.
- **Step 1 says the door is unlocked.** See §0.
- **"Type the same code" to reopen** — the multi-use property, stated plainly,
  because it is not guessable.
- WhatsApp mentioned as a *copy*, never as the primary.
- A visible human fallback. Every self-service system needs one on screen at
  the point of failure, not three clicks away in a help centre.

### A6. The WhatsApp message

New Meta template `locker_dropoff`, Utility category, six variables:

> Hi {{1}}, your Starex locker is ready.
> Order {{2}} · {{3}}
> **Locker {{4}} · Code {{5}}**
> The locker is unlocked — put your bag in, close it, then type your code to
> lock. Valid until {{6}}. Questions? Just reply.

### A7. The tracking page

[app/order/page.tsx](app/order/page.tsx) gains a locker card directly under
the status hero, shown while the order is at `placed` or `picked_up`:

```
┌────────────────────────────────┐
│  🔒 Locker B-02 · Peel Court   │
│     Code 4 7 2 9 1 3 5         │
│     Valid until 11:59pm        │
│     [ Resend to WhatsApp ]     │
└────────────────────────────────┘
```

**"Resend" re-sends the stored code. It never generates a new one.** A new
NetCode costs a credit and would confuse a resident holding the old one on
another screen. This is worth a comment in the code, because "resend" is the
sort of button someone later rewires to "regenerate".

---

## 2. Journey B — Clean laundry comes back

### B1. The driver loads it

Covered in §4. The system assigns the compartment; the driver taps once.

> **It is almost always a DIFFERENT door (clarified 15 Dec).** Her original
> compartment went back into the pool the moment the driver opened it with the
> Sub-Master and took her bag — that release is what doubles a bank's capacity
> — so by the time her laundry comes back it is quite likely holding somebody
> else's washing. The return leg claims whichever door is free then.
>
> Everything downstream has to assume the door moved: the message names the
> locker as well as the code, the tracking card shows the locker, and B2 below
> carries an explicit line telling her to check the number. Her memory of
> "I used H-01" is the thing that will send her pulling at a stranger's door.

### B2. She gets the message

New template `locker_ready`:

> Hi {{1}}, your laundry is back.
> Order {{2}}
> **Locker {{3}} at {{5}} · Code {{4}}**
> Type your code on the keypad to open the locker and take your laundry.
> Please check the locker number — this may not be the same locker you
> dropped off at.

As submitted, with its variable map, in
[supabase/whatsapp-templates/README.md](supabase/whatsapp-templates/README.md).

Note the verb changes: on the way in the code *locks*, on the way out it
*opens*. Two templates, two sentences, no shared wording. Getting cute and
reusing one template here would produce an instruction that is wrong half
the time.

The last line is not padding — see B1. It is the only thing standing between
her and the wrong door.

### B3. She collects

Types the code, door opens, takes her laundry. **We ask her to do nothing
else.** No "please leave the door open", no confirmation tap.

Two reasons. The lock stays unlocked after opening, so the next resident is
served whether she shuts the door or not. And the red LED stops flashing,
which is how the driver sees the door is free — the hardware already reports
it to the only person who needs to know. Asking a customer to perform
housekeeping for our benefit is how you get a lobby full of open doors and
an annoyed building manager.

### B4. Status

Order moves to `delivered` on the driver's return tap, not on her
collection — because **the lock cannot tell us she collected.** This is a
deliberate, documented inaccuracy: "delivered" means *we delivered it to the
locker*. The tracking page says so in those words, so nobody reads it as
"she has it in her hands".

---

## 3. Journey C — Doorstep pickup (must not regress)

The existing five-step flow, untouched. Every change above is behind
`lockerSite !== null`.

The one shared surface is `/lockers` (§6), which gains a link **to** the
normal booking flow for anyone whose building has no bank yet. Traffic
should flow locker → doorstep when there is no locker, never the reverse.

**Regression guard:** the existing checks that `/book` still server-renders
its H1 and the `$40 or more` line for crawlers must keep passing. The locker
work changed that paragraph once already, which is why
[components/BookHeadline.tsx](components/BookHeadline.tsx) exists and reads
`window.location` instead of `useSearchParams` — the latter would push the
whole page behind a Suspense boundary and prerender an empty div.

---

## 4. Journey D — The driver

He is in a lobby, one hand on a laundry bag, phone in the other, and he has
four more buildings to do. Everything below is designed for a thumb.

New route **`/admin/run`** — the locker run board. Not a tab inside the
existing admin table; a purpose-built screen, because the existing admin is
a desk tool and this is a van tool.

### D1. The run board

```
┌──────────────────────────────────────┐
│  Today's run · Fri 12 Dec            │
│                                      │
│  PEEL COURT CONDOS          2 to do  │
│  123 Main St · lobby                 │
│  ┌────────────────────────────────┐  │
│  │ 🔴 B-02  COLLECT               │  │
│  │    STX-481002 · Priya · 2 bags │  │
│  │    Wash & Fold                 │  │
│  │              [ Collected ]     │  │
│  ├────────────────────────────────┤  │
│  │ ⬜ H-01  RETURN                │  │
│  │    STX-479331 · Dev · 4 items  │  │
│  │    Dry Clean                   │  │
│  │              [ Loaded ]        │  │
│  ├────────────────────────────────┤  │
│  │ ⬜ B-01  free                  │  │
│  │ ⬜ B-03  free                  │  │
│  │ ⬜ H-02  free                  │  │
│  │ ⬜ H-03  free                  │  │
│  └────────────────────────────────┘  │
│                                      │
│  Sub-Master: ••••••••   [show]       │
└──────────────────────────────────────┘
```

- **🔴 means the red LED is flashing** on that door — the physical world and
  the board agreeing is the check that costs nothing and catches everything.
- Every door is listed, free ones included, so he can see at a glance that
  the board matches the wall.
- The Sub-Master is masked by default and revealed on tap. It is written
  nowhere else he carries.

### D2. Collecting — no code, no typing

He taps **Collected**. That is the whole interaction. He opens the door with
the Sub-Master, which also wipes the resident's code and leaves the
compartment free.

The order advances `placed → picked_up` through the existing
`/api/orders/[code]/status` route, so the customer gets the picked-up
notification she already gets today. **No new notification path, no new
Meta template.**

### D3. Returning — one tap, then the code appears

He taps **Loaded** on H-01. In that one request:

1. The compartment is marked `awaiting_pickup` and bound to the order.
2. The Codelocks API issues a multi-use NetCode for that lock. *(This is the
   human-originated, on-demand call the API Terms of Service require — see
   §6.2 of the programme plan.)*
3. The code is returned to his phone and shown large.
4. The same code is WhatsApped to the customer.

```
┌──────────────────────────────────────┐
│  H-01 · STX-479331                   │
│                                      │
│       8 2 9 4 1 0 3                  │
│                                      │
│  Type this at H-01 to lock it.       │
│  Priya has been sent the same code.  │
│                                      │
│              [ Done ]                │
└──────────────────────────────────────┘
```

He never chooses the compartment and never invents a code. **The only way he
can make a mistake is to put the bag in the wrong door** — and because a
NetCode only works on the lock it was issued for, the wrong door will refuse
to lock and tell him immediately.

> **That last sentence is only true if every lock was initialised with
> `random_id=true`.** The Codelocks documentation is explicit: locks sharing
> a timecode accept each other's NetCodes. Six locks in one bank, fitted the
> same afternoon, are exactly that case. Without a random ID the wrong door
> **locks happily**, the driver gets no signal, and a resident opens H-03 to
> find someone else's laundry — the single worst outcome this product has.
> It cannot be fixed after install without a factory reset. §6.4 of the
> programme plan; it belongs on the installer's checklist, not only here.

### D4. What he does when something is wrong

Three buttons on each tile, behind a long-press so they are never hit by
accident:

- **Out of service** — a dead battery or a broken latch. Removes the door
  from allocation immediately so no resident is sent to it.
- **Mark free** — the compartment is empty but the board thinks otherwise.
- **Reassign** — the resident used a different door than assigned. Moves the
  order to the door it is actually in.

These exist because the lock is blind and the board will drift. Designing as
though it will not is how a bank ends up with every door marked occupied and
nothing in any of them.

---

## 5. Failure states — the ones that will actually happen

Each of these is a real lobby moment, not a theoretical edge case.

### 5.1 All lockers full — the worst moment in the product

She is standing there with a bag. An error page loses the customer and
probably the building.

```
┌──────────────────────────────────────┐
│  All 3 lockers are in use right now   │
│                                      │
│  We collect at 6pm today — the       │
│  lockers free up straight after.     │
│                                      │
│  [ Text me when one is free ]        │
│  [ Book a doorstep pickup instead ]  │
│                                      │
│  Questions? 437-607-7251             │
└──────────────────────────────────────┘
```

Never the word "error". It is not her fault and nothing is broken. "Text me
when one is free" is a one-row waitlist and the cheapest demand signal we
will ever get for sizing the next bank.

This screen is also why `/l/<slug>` shows the live door count **before** she
starts a four-step booking.

### 5.2 Code generation fails at the moment of booking

Credits exhausted, API down, or Codelocks has suspended us. She has already
given her details and possibly her card.

**Never fail the order.** Create it, free the compartment hold, and show:

> Booked — order STX-481002. Your locker code is taking a moment; we'll
> WhatsApp it within a few minutes. If it hasn't arrived by then, call
> 437-607-7251.

and raise a staff alarm immediately. An order with no code is recoverable in
sixty seconds by a human with the Connect app. A lost booking is not.

### 5.3 Credits run to zero

This is a **total outage across every building at once** — no resident can
drop off or collect anywhere.

- Store the balance after every API call.
- Alarm below a week of cover, through the existing notification-health
  path that already surfaces WhatsApp problems
  ([components/NotificationHealthBanner.tsx](components/NotificationHealthBanner.tsx)).
- The alarm goes to WhatsApp, not an admin page nobody has open on a Sunday.

### 5.4 She forgets the code

It is on the tracking page and in WhatsApp. **Resend sends the stored code
and costs nothing.** Never regenerate (§A7).

The trap worth naming, because it is invisible: asking the API again with
identical parameters returns **the same digits** and does not invalidate the
earlier code. So a regenerate path would look like it worked perfectly — and
quietly spend a credit every time support touched it. There is no symptom
until the bill. Resend reads the database; nothing in the support flow may
call the NetCode endpoint.

### 5.5 The code does not work

Four real causes, in order of likelihood: **wrong door**, **flat battery**,
**expired code**, and **clock drift on the lock** — which now means a lock
whose initialisation sequence was typed long after it was generated, not a
daylight-saving change. The platform handles DST (§6.6 of the programme
plan), so a seasonal switch is no longer on this list; a botched install
is.

On-screen path is the phone number. Behind it the driver has the Sub-Master
and the override key, and the Connect app can issue a fresh code on the spot.
Worth a one-page card in the van listing the four causes in that order.

### 5.6 She books and never turns up

The compartment is held against an order that will never arrive. The
driver's run clears it — he sees an unlit door marked occupied and taps
**Mark free**. Belt and braces: a nightly job releases any `awaiting_dropoff`
hold older than 24 hours.

That job only touches *our* database — it issues no NetCode — so it does not
run foul of the no-scheduled-requests clause in the Codelocks terms.

### 5.7 Two residents book at the same instant

Handled in SQL by `for update skip locked`. Worth an integration test; it is
exactly the bug that never appears in testing and always appears on the
first busy evening.

### 5.8 She cancels after getting her code

Free the compartment. The stale code dies on next use via Program 15, and
expires that night regardless. No API call needed, so no credit is spent on
a cancellation.

---

## 6. `/lockers` — the public directory

Sushil's "location-wise availability", and an SEO asset nobody in this
market has built. *Laundry locker Brampton* currently returns nothing useful.

```
┌──────────────────────────────────────┐
│  Starex lockers near you             │
│                                      │
│  BRAMPTON                            │
│  ┌────────────────────────────────┐  │
│  │ Peel Court Condos              │  │
│  │ 123 Main St · lobby, left of   │  │
│  │ the mailboxes                  │  │
│  │ ● 3 of 3 free     [ Book ]     │  │
│  ├────────────────────────────────┤  │
│  │ Starex @ Queen St Plaza  SHOP  │  │
│  │ 456 Queen St E                 │  │
│  │ ● 1 of 3 free     [ Book ]     │  │
│  └────────────────────────────────┘  │
│                                      │
│  No locker in your building?         │
│  [ Book a doorstep pickup ]          │
│  [ Ask us to install one ]           │
└──────────────────────────────────────┘
```

"Ask us to install one" posts to the existing contact route and is the
cheapest building-lead generator available — residents asking their own
property manager is a far better sales channel than cold outreach.

Retail sites carry a **SHOP** chip because the rules differ: no suite number,
and the minimum may still apply (`waive_minimum` per site).

---

## 7. Journey E — Owner and admin

Three additions to [app/admin/page.tsx](app/admin/page.tsx), which already
has a tab mechanism (`?tab=`) and a KPI strip.

**New tab: Lockers.** One card per site — doors, occupancy, orders today,
last driver visit. Add a building: slug, name, address, city, kind,
`waive_minimum`, compartment labels and kinds, and each lock's Codelocks
Lock ID. That last field is what every API call depends on and it exists
nowhere else, so it is a required field with a format check, not a free
text box.

**New KPI tile: locker credits.** Balance and days of cover, red below a
week. It sits in the same strip as New orders and Messages because it is
the same class of fact: something that stops the business if ignored.

**Per-order drawer** ([components/AppOrderDrawer.tsx](components/AppOrderDrawer.tsx))
gains a locker row — site, compartment, both codes with issue times, and the
credits spent. The drawer already special-cases locker orders at weigh-in
via `isLockerOrder()`; that call gets replaced by the `locker_site_id`
column.

---

## 8. File-by-file

### New

| File | What it does |
|---|---|
| `supabase/2026-12-__-lockers.sql` | The four tables + two `orders` columns from §7 of the programme plan |
| `lib/codelocks.ts` | API client. Carries the ToS comment: every call human-originated |
| `lib/lockerAllocation.ts` | `for update skip locked` allocator, compartment-kind rules |
| `app/l/[slug]/page.tsx` | QR target. Resolves site, shows live availability, hands to booking |
| `app/lockers/page.tsx` + `layout.tsx` | Public directory, with metadata for local SEO |
| `app/admin/run/page.tsx` | Driver run board |
| `app/api/lockers/[slug]/availability/route.ts` | Live free-door count |
| `app/api/lockers/waitlist/route.ts` | "Text me when one is free" |
| `app/api/admin/lockers/compartment/[id]/route.ts` | Driver state changes; issues the return NetCode |
| `components/LockerCodeCard.tsx` | The door+code panel. Used on success screen, tracking page, run board |
| `components/LockerRunBoard.tsx` | Run board client component |
| `scripts/check-locker-allocation.mjs` | Allocator under concurrency, in the style of the three existing check scripts |

### Changed

| File | Change |
|---|---|
| [lib/lockers.ts](lib/lockers.ts) | Array → database. Keep the helpers; drop `LOCKER_NOTE_MARKER` and `isLockerOrder` once `locker_site_id` lands |
| [app/book/page.tsx](app/book/page.tsx) | `stepsFor()` drops `schedule` for locker bookings; success screen renders `LockerCodeCard` |
| [app/api/bookings/route.ts](app/api/bookings/route.ts) | Allocate compartment, issue drop-off NetCode, return door + code; §5.2 fallback on failure |
| [app/order/page.tsx](app/order/page.tsx) | Locker card under the status hero; resend button |
| [app/admin/page.tsx](app/admin/page.tsx) | Lockers tab; credits KPI tile |
| [components/AdminTabs.tsx](components/AdminTabs.tsx) | The new tab |
| [components/AppOrderDrawer.tsx](components/AppOrderDrawer.tsx) | Locker row; `isLockerOrder()` → `locker_site_id` |
| [lib/notifications.ts](lib/notifications.ts) | Two template entries + two env vars |
| [lib/pricing.ts](lib/pricing.ts) | `waiveMinimum` sourced from the site's `waive_minimum`, not a boolean passed down from a query string |
| [next.config.js](next.config.js) | `/book?locker=x` → `/l/x` kept as an alias, not a redirect — printed signs must keep working |

### Untouched on purpose

[components/BookHeadline.tsx](components/BookHeadline.tsx) stays exactly as
it is. It reads `window.location` rather than `useSearchParams` because the
latter forces the whole page subtree behind a Suspense boundary and
prerenders an empty div, which silently removed the `$40 or more` line from
the HTML crawlers see. That reasoning is not obvious from the code and is
easy to "clean up" into a regression.

---

## 9. Build order

Phases 1–3 need **no answer from David and no hardware**. They are the long
pole and they can start now.

**Phase 1 — data.** Migration, `locker_sites` replacing the hardcoded array,
`locker_site_id` on orders, retire the `[LOCKER]` marker. Seed the pilot
building. Nothing user-visible; everything downstream depends on it.

**Phase 2 — the resident path.** `/l/<slug>`, four-step booking, allocator,
`LockerCodeCard`, success screen, tracking card, `/lockers` directory. Run
it against a **stub issuer** that returns a fake 7-digit code — the entire
customer journey is testable end to end before a lock exists.

**Phase 3 — the driver path.** Run board, collect and load actions, the
three recovery buttons. Also stubbed.

**Phase 4 — Codelocks.** Swap the stub for `lib/codelocks.ts`. If the
interface is right this is a one-file change and an env var. Needs: the
developer application submitted, the `x-api-key`, and per lock its
`dev_access_right_uuid`, `time_code`, `random_id` and duration catalogue —
all four captured at install and none recoverable afterwards (§5 of the
programme plan). The blocking *answer*, rather than artefact, is whether a
multi-use duration exists for this model at our window (§6.5); daylight
saving is no longer a blocker (§6.6).

**Phase 5 — WhatsApp.** Submit `locker_dropoff` and `locker_ready` as
Utility templates. **Submit on day one of Phase 2**, not here — Meta's queue
is the longest lead time in the plan and it costs nothing to start. This
phase is just wiring the approved SIDs in.

**Phase 6 — pilot.** One bank, real residents. Watch three numbers: doors
used per day against the three-drop-off ceiling, the share of driver visits
where the board actually gets updated, and **credits per completed order —
if it is not exactly 2.0, something is issuing codes we did not intend.**

---

## 10. Copy, in one place

Everything a resident reads, so it can be reviewed as a whole rather than
discovered in eleven components.

| Where | Words |
|---|---|
| Sign | Scan & book · Get your code · Load & lock |
| Sign | No minimum order — even one shirt. |
| `/l/<slug>` | 3 of 3 lockers free |
| `/l/<slug>` | We collect weekdays at 6pm. Drop in before then and it goes out today. |
| Confirm step | Your locker number and code appear on the next screen. |
| Success | Locker B-02 is unlocked. Open it. |
| Success | Put your bag in and close the door. |
| Success | Type your code to lock it. |
| Success | Need to open it again? Type the same code. |
| Success | Valid until 11:59pm tonight. |
| WhatsApp (drop-off) | The locker is unlocked — put your bag in, close it, then type your code to lock. |
| WhatsApp (ready) | Your laundry is back. Type the code to open. |
| Full | All 3 lockers are in use right now. We collect at 6pm today — the lockers free up straight after. |
| Code failed | Your locker code is taking a moment; we'll WhatsApp it within a few minutes. |
| Everywhere | Code not working? Call 437-607-7251 |

Two rules this copy follows and future copy should too. **Never the word
"error"** on a resident-facing locker screen — nothing she did caused it and
she cannot fix it. And **never "please leave the door open"** or any other
request that asks a customer to do housekeeping for our benefit; the red LED
already tells the driver what he needs to know.
