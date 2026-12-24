# WhatsApp Content Templates

WhatsApp Business will not send free-form, business-initiated messages. Every
message in `lib/notifications.ts` goes out as a Meta-approved **Content
Template**; anything else is rejected by Twilio with error **63016**.

This directory exists because `lib/notifications.ts` has always pointed here
for the submitted wording and the directory did not exist — so the approved
text of the live templates was recorded nowhere, and the only copy was inside
the Twilio console. Changing a template means resubmitting it for approval, and
you cannot resubmit wording you cannot find.

**Variables are positional.** `{{1}}`, `{{2}}` … map to the numbered keys in
the `dispatchWhatsApp()` call. Reordering them in code without resubmitting the
template silently puts the order code where the name should be.

**Submit as Utility, not Marketing.** These are transactional messages about an
order the customer placed. Utility templates are not subject to marketing
opt-out and are far more likely to be approved quickly.

---

## Locker templates

Submitted 15 Dec 2026. Env vars: `TWILIO_TEMPLATE_LOCKER_DROPOFF`,
`TWILIO_TEMPLATE_LOCKER_READY`.

### `locker_dropoff` — she has booked and the door is held

Variables: `1` name · `2` order code · `3` locker label · `4` code · `5` building

```
Hi {{1}}, your Starex locker is ready.

Order {{2}}
Locker {{3}} at {{5}}
Code: {{4}}

The door is already unlocked. Put your bag in, close the door, then type your
code on the keypad to lock it.

Keep this code until we collect — it reopens this door if you need to add
something. When your laundry is back we'll send you a new code and locker number.
```

> **The last line was wrong until 24 Dec 2026 and must be resubmitted.** It
> read "the same one opens your locker when your laundry comes back", which the
> product has never done: her door returns to the pool the moment the driver
> empties it, and the return leg issues a fresh NetCode for whichever door is
> free. `locker_ready` below has always warned her the locker may differ, so
> the two templates contradicted each other. If this template was approved with
> the old wording, the approved copy is still wrong — edit it in the Content
> Template Builder and resubmit before the first real bank goes live.

> **The second line of the instruction is the one that matters and it is
> counterintuitive.** In NetCode Public mode the compartment sits unlocked and
> the code *locks* it. Wording like "enter your code to open your locker" would
> be the most expensive sentence Starex has ever sent: she would stand at a
> bank typing into a keypad at a door that was never locked.

### `locker_ready` — clean laundry is back in a locker

Variables: `1` name · `2` order code · `3` locker label · `4` code · `5` building

```
Hi {{1}}, your laundry is back.

Order {{2}}
Locker {{3}} at {{5}}
Code: {{4}}

Type your code on the keypad to open the locker and take your laundry.

Please check the locker number — this may not be the same locker you dropped
off at.
```

> **That last line is not padding.** Her original door went back into the pool
> the moment the driver took her bag, so it is probably holding somebody else's
> washing now. Without the warning she goes to the door she remembers and pulls
> at a stranger's laundry.

---

## The eight existing templates

Wording **not recorded** — recover it from the Twilio console
(Messaging → Content Template Builder) and paste it here. Until then, nobody
can change one of these without guessing what it currently says.

| Event key | Env var | Variables sent |
|---|---|---|
| `booking_confirmed` | `TWILIO_TEMPLATE_BOOKING_CONFIRMED` | 1 name · 2 code · 3 service · 4 date & window · 5 address |
| `picked_up` | `TWILIO_TEMPLATE_PICKED_UP` | 1 name · 2 code |
| `confirmed` | `TWILIO_TEMPLATE_CONFIRMED` | 1 name · 2 code |
| `ready_for_delivery` | `TWILIO_TEMPLATE_READY_FOR_DELIVERY` | 1 name · 2 code |
| `delivered` | `TWILIO_TEMPLATE_DELIVERED` | 1 name · 2 code |
| `cancelled` | `TWILIO_TEMPLATE_CANCELLED` | 1 name · 2 code |
| `custom_note` | `TWILIO_TEMPLATE_CUSTOM_NOTE` | 1 name · 2 code · 3 message |
| `payment_received` | `TWILIO_TEMPLATE_PAYMENT_RECEIVED` | 1 name · 2 code |

---

## Adding a template

1. Write the wording here first, with its variable map.
2. Submit it in the Twilio Content Template Builder as **Utility**.
3. Approval is the longest lead time in any locker work and costs nothing to
   start — submit on the day a building is agreed, not the day you need it.
4. Put the approved Content SID in the matching env var.
5. Add the event key to `WHATSAPP_TEMPLATES` in `lib/notifications.ts`.

Until step 4, `dispatchWhatsApp()` skips the send silently and logs it as
`skipped`. That is deliberate — a missing template must never fail a booking —
but it does mean an unsubmitted template looks like success. Check
`notification_log` rather than assuming.
