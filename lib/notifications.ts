import { Resend } from "resend";
import { getSupabaseAdmin } from "./supabaseAdmin";
import { BUSINESS_NAME } from "./pricing";
import { CANCELLATION_FEES, type NoticeBand } from "./cancellation";
import { SITE_ORIGIN, CONTACT, GOOGLE_REVIEWS } from "./site";
import { isMetaTestNumber } from "./whatsappSender";

// Undefined until RESEND_API_KEY is set — email sends are skipped gracefully until then,
// same as the Twilio WhatsApp path below.
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// The address emails are sent from. Set RESEND_FROM_EMAIL to an address on a
// domain you've verified in Resend (e.g. bookings@starexlaundrydryclean.ca) to send to
// real customers. Until then it falls back to Resend's shared test sender,
// which can only deliver to the Resend account owner's own address — enough for
// owner alerts, but customer confirmations will be rejected until a domain is
// verified. Exported so every send site (here + the issues route) stays in sync.
const FROM_ADDRESS = process.env.RESEND_FROM_EMAIL || "onboarding@resend.dev";
export const FROM_EMAIL = `${BUSINESS_NAME} <${FROM_ADDRESS}>`;
// The From address has to live on the domain verified in Resend
// (starexlaundrydryclean.ca) or delivery breaks — but that mailbox isn't one
// the owner actually checks. Every customer-facing send sets replyTo to the
// real inbox instead, so "just reply to this message" (several templates say
// exactly that) actually reaches someone.
export const REPLY_TO = CONTACT.email;
// Reuses the same https-only guard as SEO surfaces — a stray
// NEXT_PUBLIC_SITE_URL=http://localhost in the deploy environment must never
// leak into a real customer's email as their "Track My Order" link.
const SITE_URL = SITE_ORIGIN;

// Customer-supplied text (names, addresses, messages) goes into HTML emails —
// escape it so a crafted booking can't inject markup into the owner's inbox.
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type BookingNotificationPayload = {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  serviceType: string;
  pickupDate: string;
  pickupTimeSlot: string;
  pickupAddress: string;
  // Where this booking came from — "facebook / paid", "google", "direct".
  // Shown only to the owner, so the ad spend can finally be tied to orders.
  source?: string;
};

// Status change messages sent to the customer. Keys must match VALID_STATUSES
// in lib/services/order.service.ts, not an arbitrary label.
//
// Reordered per client request (2026-08-16): Confirmed now happens AFTER
// Picked Up. Picked Up fires the moment the courier collects the order —
// it's explicitly NOT a verification, so its copy says so directly.
// Confirmed only fires once staff have received, verified, weighed, and
// priced the order (see the AppOrderDrawer payment panel, gated to appear
// starting at Confirmed) — refined again 2026-08-18 per client to drop the
// "checked in" phrasing and make clear Picked Up isn't yet verified. Ready
// for Delivery prompts payment instead of just saying the driver is on the
// way, since delivery isn't dispatched until payment clears.
const STATUS_MESSAGES: Partial<Record<string, { subject: string; body: string; whatsapp: string }>> = {
  picked_up: {
    subject: "We've picked up your laundry!",
    body: "Your laundry has been picked up from your door. It hasn't been verified yet — we'll notify you again once we've received and confirmed it at our facility.",
    whatsapp: "We've picked up your laundry from your door. It hasn't been verified yet — we'll message you again once we've received and confirmed it.",
  },
  confirmed: {
    subject: "Your order has been verified!",
    body: "We've received and verified your order — cleaning is now underway.",
    whatsapp: "We've received and verified your order — cleaning is now underway. We'll message you when it's ready!",
  },
  ready_for_delivery: {
    subject: "Your order is ready — please complete payment",
    body: "Your laundry is cleaned and ready! Please complete payment now so we can schedule your delivery.",
    whatsapp: "Your laundry is ready! Please complete payment now so we can schedule your delivery.",
  },
  delivered: {
    subject: "Your laundry has been delivered!",
    body: "Your order has been delivered. Thank you for choosing Starex — we hope to see you again soon!",
    whatsapp: "Your laundry has been delivered! Thanks for choosing Starex. See you next time!",
  },
  cancelled: {
    subject: "Your order has been cancelled",
    body: "Your order has been cancelled. If this wasn't expected or you have any questions, just reply to this email and we'll sort it out.",
    whatsapp: "Your order has been cancelled. If this wasn't expected or you have any questions, just reply to this message and we'll sort it out.",
  },
};

// Called right after a booking is created
export async function sendBookingConfirmation(payload: BookingNotificationPayload) {
  await Promise.allSettled([
    sendBookingEmail(payload),
    sendBookingWhatsApp(payload),
  ]);
}

// Called when staff updates order status. `note` is an optional discrepancy
// or flag (e.g. "one shirt has a stain that won't fully lift") staff can
// attach to the transition — it's folded into this same email/WhatsApp send
// rather than requiring a second "Notify customer" message, so the customer
// gets one combined update instead of two separate ones for the same event.
export async function sendStatusNotification(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  customerPhone: string,
  newStatus: string,
  note?: string | null
) {
  const msg = STATUS_MESSAGES[newStatus];
  if (!msg) return; // not all status changes warrant a customer notification

  await Promise.allSettled([
    sendStatusEmail(orderId, orderCode, customerName, customerEmail, newStatus, msg, note),
    sendStatusWhatsApp(orderId, orderCode, customerName, customerPhone, newStatus),
  ]);
}

// Confirms a successful charge — distinct from the pipeline status
// messages, since payment can clear at any point from Confirmed through
// Ready for Delivery and isn't itself a status change. Called from all
// three payment-success paths: the admin's "Charge Card", "Mark Paid"
// (manual), and the customer's own "Pay Now". Doubles as the order's
// invoice — an itemized subtotal/HST/total breakdown, not just a thank-you.
const LEGAL_NAME = "Royal Art Treasure Inc.";

export async function sendPaymentReceived(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  customerPhone: string,
  breakdown: { subtotal: number; hst: number; total: number }
) {
  await Promise.allSettled([
    sendPaymentReceivedEmail(orderId, orderCode, customerName, customerEmail, breakdown),
    dispatchWhatsApp(orderId, customerPhone, "payment_received", {
      "1": customerName,
      "2": orderCode,
      "3": breakdown.total.toFixed(2),
    }),
  ]);
}

async function sendPaymentReceivedEmail(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  { subtotal, hst, total }: { subtotal: number; hst: number; total: number }
) {
  if (!resend) {
    await logNotification(orderId, "email", "payment_received", "skipped");
    return;
  }
  const hstNumber = process.env.HST_REGISTRATION_NUMBER;
  const row = (label: string, value: string, bold = false) => `
    <tr>
      <td style="padding:6px 0;color:${bold ? "#1a1a2e" : "#666"};font-size:${bold ? "15px" : "13px"};font-weight:${bold ? 700 : 400};">${label}</td>
      <td style="padding:6px 0;text-align:right;color:${bold ? "#1a1a2e" : "#333"};font-size:${bold ? "15px" : "13px"};font-weight:${bold ? 700 : 600};">${value}</td>
    </tr>`;
  const content = `
    <p style="margin:0 0 4px;color:#555;font-size:15px;line-height:1.5;">Hi ${escapeHtml(customerName)},</p>
    <p style="margin:0 0 24px;color:#1a1a2e;font-size:16px;line-height:1.6;font-weight:500;">We've received your payment — thank you!</p>
    <div style="background:#f7f7fa;border-radius:12px;padding:20px 24px;margin:0 0 24px;">
      <p style="margin:0 0 4px;color:#888;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;">Invoice</p>
      <p style="margin:0 0 16px;color:#1a1a2e;font-size:15px;font-weight:600;">${LEGAL_NAME}${hstNumber ? ` — HST# ${escapeHtml(hstNumber)}` : ""}</p>
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="padding:4px 0;color:#666;font-size:13px;">Order</td><td style="padding:4px 0;text-align:right;font-family:monospace;font-weight:700;color:#ED1D24;font-size:14px;">${orderCode}</td></tr>
        ${row("Subtotal", `$${subtotal.toFixed(2)} CAD`)}
        ${row("HST (13%)", `$${hst.toFixed(2)} CAD`)}
        ${row("Total paid", `$${total.toFixed(2)} CAD`, true)}
      </table>
    </div>
    <p style="margin:0 0 28px;color:#888;font-size:13px;">We'll notify you once your order is out for delivery.</p>
    <a href="${SITE_URL}/order"
       style="display:block;background:#ED1D24;color:#ffffff;text-decoration:none;text-align:center;padding:14px 24px;border-radius:8px;font-weight:600;font-size:15px;">
      Track My Order →
    </a>`;
  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: customerEmail,
      replyTo: REPLY_TO,
      subject: `Payment received — thank you! — Order ${orderCode}`,
      html: emailShell(content),
    });
    await logNotification(orderId, "email", "payment_received", error ? "failed" : "sent", data?.id);
  } catch {
    await logNotification(orderId, "email", "payment_received", "failed");
  }
}

// Ad-hoc note to a specific customer about their order — e.g. a garment
// discrepancy staff spotted before processing ("this stain won't fully
// remove", "returning unprocessed — fabric too damaged to clean safely").
// Independent of the status pipeline: doesn't require a status change, just
// a message the customer needs to see. Called from the admin console's
// order drawer.
export async function sendCustomerNote(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  customerPhone: string,
  message: string
) {
  await Promise.allSettled([
    sendCustomerNoteEmail(orderId, orderCode, customerName, customerEmail, message),
    dispatchWhatsApp(orderId, customerPhone, "custom_note", {
      "1": customerName,
      "2": orderCode,
      "3": message,
    }),
  ]);
}

async function sendCustomerNoteEmail(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  message: string
) {
  if (!resend) {
    await logNotification(orderId, "email", "custom_note", "skipped");
    return;
  }
  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: customerEmail,
      replyTo: REPLY_TO,
      subject: `A note about your order — ${orderCode}`,
      html: buildStatusEmailHtml(customerName, orderCode, escapeHtml(message).replace(/\n/g, "<br>")),
    });
    await logNotification(orderId, "email", "custom_note", error ? "failed" : "sent", data?.id);
  } catch {
    await logNotification(orderId, "email", "custom_note", "failed");
  }
}

// ─── Locker codes ──────────────────────────────────────────────────

/**
 * Send a locker door number and code, by WhatsApp and email both.
 *
 * Both channels, deliberately and always. A code is useless at the moment she
 * needs it if it went to the one place she is not looking — and unlike a
 * status update, there is no recovering from that standing in a lobby with a
 * bag. Email is also the channel that survives: WhatsApp messages get buried
 * under a day of chat, and she may need this code 48 hours later to collect.
 *
 * `purpose` picks the wording, and the difference between the two is not
 * cosmetic:
 *
 *   dropoff — the door is ALREADY OPEN and her code LOCKS it.
 *   pickup  — the driver has locked it and her code OPENS it.
 *
 * Same code, opposite instruction, because in NetCode Public mode the same
 * digits do both jobs. Copy that gets this backwards is the most expensive
 * sentence in the product: she stands there typing at a door that was never
 * locked, or waits for a door to open that she has just locked again.
 *
 * The compartment label is never omitted from the pickup message. The door she
 * collects from is usually NOT the one she dropped into — hers went back into
 * the pool the moment the driver took the bag — so assuming is how she ends up
 * pulling at a stranger's laundry.
 */
export async function sendLockerCode(p: {
  orderId: string;
  orderCode: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  building: string;
  compartment: string;
  code: string;
  validUntil: Date;
  purpose: "dropoff" | "pickup";
  /** True when no Codelocks key is set — says so, rather than looking real. */
  stub?: boolean;
}) {
  await Promise.allSettled([
    sendLockerCodeEmail(p),
    dispatchWhatsApp(p.orderId, p.customerPhone, `locker_${p.purpose}`, {
      "1": p.customerName,
      "2": p.orderCode,
      "3": p.compartment,
      "4": p.code,
      "5": p.building,
    }),
  ]);
}

function lockerInstruction(purpose: "dropoff" | "pickup", compartment: string) {
  return purpose === "dropoff"
    ? {
        heading: "Your locker is ready",
        lead: `Locker <strong>${escapeHtml(compartment)}</strong> is being held for you. The door is already unlocked.`,
        steps: [
          `Put your bag in locker ${escapeHtml(compartment)}.`,
          "Close the door.",
          "Type your code on the keypad to lock it.",
        ],
        // NOT "the same one opens it when it comes back clean". It does not.
        // Her door goes back into the pool the moment the driver empties it,
        // and the return leg issues a fresh NetCode for whichever door is
        // free -- which is exactly what the pickup branch below has always
        // told her. This sentence was promising the opposite in the one
        // message she keeps, so she would arrive at the wrong door with a
        // dead code and conclude we had lost her laundry.
        keep: "Keep this code until we collect — it reopens this door if you need to add something. When your laundry is back we'll send you a new code and locker number.",
      }
    : {
        heading: "Your laundry is back",
        lead: `Your clean laundry is waiting in locker <strong>${escapeHtml(compartment)}</strong>.`,
        steps: [
          `Go to locker ${escapeHtml(compartment)}.`,
          "Type your code on the keypad to open it.",
          "Take your laundry — the door can stay open for the next person.",
        ],
        keep: `Please note this may not be the same locker you dropped off at — collect from ${escapeHtml(compartment)}.`,
      };
}

async function sendLockerCodeEmail(p: {
  orderId: string; orderCode: string; customerName: string; customerEmail: string;
  building: string; compartment: string; code: string; validUntil: Date;
  purpose: "dropoff" | "pickup"; stub?: boolean;
}) {
  if (!resend) {
    await logNotification(p.orderId, "email", `locker_${p.purpose}`, "skipped");
    return;
  }
  const t = lockerInstruction(p.purpose, p.compartment);
  const until = p.validUntil.toLocaleString("en-CA", {
    timeZone: "America/Toronto", weekday: "long", hour: "numeric", minute: "2-digit",
  });
  // Spaced, because she is reading digits off a screen and typing them into a
  // keypad one at a time, probably one-handed, probably holding a bag.
  const spaced = p.code.split("").join(" ");

  const content = `
    <h2 style="margin:0 0 6px;color:#1a1a2e;font-size:20px;">${t.heading}</h2>
    <p style="margin:0 0 20px;color:#555;font-size:15px;line-height:1.5;">
      Hi ${escapeHtml(p.customerName)}, ${t.lead}
    </p>

    <table width="100%" cellpadding="0" cellspacing="0" role="presentation"
           style="border:2px solid #ED1D24;border-radius:12px;margin:0 0 24px;">
      <tr><td style="padding:24px;text-align:center;">
        <p style="margin:0 0 2px;color:#999;font-size:12px;text-transform:uppercase;letter-spacing:1px;">${escapeHtml(p.building)}</p>
        <p style="margin:0 0 2px;color:#1a1a2e;font-size:38px;font-weight:700;line-height:1.1;">${escapeHtml(p.compartment)}</p>
        <p style="margin:0 0 18px;color:#999;font-size:13px;">your locker</p>
        <p style="margin:0 0 2px;color:#ED1D24;font-size:30px;font-weight:700;letter-spacing:6px;">${escapeHtml(spaced)}</p>
        <p style="margin:0;color:#999;font-size:13px;">your code</p>
      </td></tr>
    </table>

    <ol style="margin:0 0 20px;padding-left:20px;color:#555;font-size:15px;line-height:1.7;">
      ${t.steps.map(s => `<li>${s}</li>`).join("")}
    </ol>

    <p style="margin:0 0 20px;padding:14px 16px;background:#f7f7f7;border-radius:8px;color:#555;font-size:14px;line-height:1.6;">
      ${t.keep}
    </p>

    <p style="margin:0 0 6px;color:#888;font-size:13px;">Works until ${escapeHtml(until)}.</p>
    <p style="margin:0;color:#888;font-size:13px;">Order ${escapeHtml(p.orderCode)}</p>
    ${p.stub ? `<p style="margin:18px 0 0;padding:10px 12px;background:#fff1f1;border-radius:8px;color:#B30F14;font-size:13px;font-weight:700;">TEST CODE — this opens nothing. No Codelocks key is configured.</p>` : ""}
  `;

  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: p.customerEmail,
      replyTo: REPLY_TO,
      subject: p.purpose === "dropoff"
        ? `Locker ${p.compartment} is yours — your code is inside (${p.orderCode})`
        : `Your laundry is in locker ${p.compartment} — ${p.orderCode}`,
      html: emailShell(content),
    });
    await logNotification(p.orderId, "email", `locker_${p.purpose}`, error ? "failed" : "sent", data?.id);
  } catch {
    await logNotification(p.orderId, "email", `locker_${p.purpose}`, "failed");
  }
}

// ─── Owner notifications ────────────────────────────────────────────────────
// Alerts the owner's inbox on new activity, so they don't have to keep
// refreshing /admin to notice a new booking or message. Set
// ADMIN_NOTIFICATION_EMAIL (and RESEND_API_KEY) in the environment to enable —
// both are optional and this no-ops silently until they're set.

export async function notifyOwnerOfNewOrder(p: BookingNotificationPayload) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      replyTo: p.customerEmail,
      subject: `New booking — Order ${p.orderCode} (${formatService(p.serviceType)})`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">New Booking Received</h2>
          <table width="100%" cellpadding="6" cellspacing="0" style="font-size:14px;color:#4A4A4A;">
            <tr><td style="color:#6B7280;width:120px">Order</td><td><strong style="font-family:monospace">${p.orderCode}</strong></td></tr>
            <tr><td style="color:#6B7280">Customer</td><td>${escapeHtml(p.customerName)} — ${escapeHtml(p.customerEmail)} — ${escapeHtml(p.customerPhone)}</td></tr>
            <tr><td style="color:#6B7280">Service</td><td>${formatService(p.serviceType)}</td></tr>
            <tr><td style="color:#6B7280">Pickup</td><td>${formatDate(p.pickupDate)} · ${escapeHtml(p.pickupTimeSlot)}</td></tr>
            <tr><td style="color:#6B7280">Address</td><td>${escapeHtml(p.pickupAddress)}</td></tr>
            ${p.source ? `<tr><td style="color:#6B7280">Came from</td><td><strong>${escapeHtml(p.source)}</strong></td></tr>` : ""}
          </table>
          <a href="${SITE_URL}/admin" style="display:inline-block;margin-top:16px;color:#ED1D24;">Open Admin Console →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — never block the booking flow on a notification failure.
  }
}

export async function notifyOwnerOfNewContact(p: { name: string; email: string; subject?: string | null; message: string }) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      replyTo: p.email,
      subject: `New contact message${p.subject ? `: ${p.subject}` : ""}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">New Contact Message</h2>
          <table width="100%" cellpadding="6" cellspacing="0" style="font-size:14px;color:#4A4A4A;">
            <tr><td style="color:#6B7280;width:120px">From</td><td>${escapeHtml(p.name)} — ${escapeHtml(p.email)}</td></tr>
            ${p.subject ? `<tr><td style="color:#6B7280">Subject</td><td>${escapeHtml(p.subject)}</td></tr>` : ""}
          </table>
          <div style="background:#fdf2f4;border-left:3px solid #ED1D24;padding:16px;margin:16px 0;border-radius:4px;">
            <p style="margin:0;font-size:14px;color:#4A4A4A;">${escapeHtml(p.message).replace(/\n/g, "<br>")}</p>
          </div>
          <a href="${SITE_URL}/admin?tab=contacts" style="display:inline-block;color:#ED1D24;">Open Admin Console →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — never block the contact form on a notification failure.
  }
}

// Fires the moment a customer pays their own invoice online. Until this
// existed the owner had no way to find out except by opening /admin and
// looking — payment came in silently, and any delivery timing the customer
// wanted never reached anyone (per client, 2026-09-25). The customer's
// requested delivery window, typed on the payment page, is the headline of
// this email: it's the thing staff have to act on.
export async function notifyOwnerOfPayment(p: {
  orderCode: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  breakdown: { subtotal: number; hst: number; total: number };
  deliveryRequest?: string | null;
}) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;
  const delivery = p.deliveryRequest?.trim();
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      replyTo: p.customerEmail,
      subject: delivery
        ? `Paid — Order ${p.orderCode} — wants delivery ${delivery}`
        : `Paid — Order ${p.orderCode} — $${p.breakdown.total.toFixed(2)} CAD`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">Customer Paid Their Invoice</h2>
          <p style="font-size:15px;color:#1a1a2e;margin:0 0 16px;">
            ${escapeHtml(p.customerName)} has paid order
            <strong style="font-family:monospace">${escapeHtml(p.orderCode)}</strong> online.
          </p>
          ${delivery ? `
          <div style="background:#FFFBEB;border-left:3px solid #F59E0B;padding:16px;margin:0 0 16px;border-radius:4px;">
            <p style="margin:0 0 4px;color:#92400E;font-size:12px;text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Delivery requested</p>
            <p style="margin:0;font-size:15px;color:#1a1a2e;font-weight:600;">${escapeHtml(delivery).replace(/\n/g, "<br>")}</p>
          </div>` : `
          <p style="margin:0 0 16px;color:#6B7280;font-size:13px;">No delivery window came through with this payment — check the order in the console before contacting them, in case they gave one another way.</p>`}
          <table width="100%" cellpadding="6" cellspacing="0" style="font-size:14px;color:#4A4A4A;">
            <tr><td style="color:#6B7280;width:140px">Customer</td><td>${escapeHtml(p.customerName)} — ${escapeHtml(p.customerEmail)} — ${escapeHtml(p.customerPhone)}</td></tr>
            <tr><td style="color:#6B7280">Subtotal</td><td>$${p.breakdown.subtotal.toFixed(2)} CAD</td></tr>
            <tr><td style="color:#6B7280">HST (13%)</td><td>$${p.breakdown.hst.toFixed(2)} CAD</td></tr>
            <tr><td style="color:#6B7280">Total paid</td><td><strong>$${p.breakdown.total.toFixed(2)} CAD</strong></td></tr>
          </table>
          <a href="${SITE_URL}/admin?tab=orders&q=${encodeURIComponent(p.orderCode)}" style="display:inline-block;margin-top:16px;color:#ED1D24;">Open Admin Console →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — a failed owner alert must never fail the customer's payment.
  }
}

/**
 * A pickup has been cancelled. Sent whether the customer did it themselves or
 * staff did it on their behalf, because the operational consequence is the
 * same: a van may already be routed for that window.
 *
 * The subject line leads with how much notice was given — that's the part the
 * owner acts on, and on a short-notice cancellation he may want to ring the
 * customer before the driver leaves.
 */
export async function notifyOwnerOfCancellation(p: {
  orderCode: string;
  customerName: string;
  customerPhone: string;
  pickupDate: string;
  pickupTimeSlot: string | null;
  cancelledBy: "customer" | "staff";
  band: NoticeBand;
  hoursNotice: number;
  reason: string | null;
  priceCad: number | null;
  paid: boolean;
}) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;

  const F = CANCELLATION_FEES;
  const bandLabel: Record<NoticeBand, string> = {
    free: `${F.freeFromHours}+ hours' notice — no fee`,
    reduced: `${F.reducedFromHours}–${F.freeFromHours} hours' notice — $${F.reducedFeeCad} fee may apply`,
    late: `Under ${F.reducedFromHours} hours' notice — $${F.lateFeeCad} fee may apply`,
    no_show: `Pickup window already started — $${F.lateFeeCad} fee may apply`,
  };
  const label = bandLabel[p.band];
  const urgent = p.band !== "free";

  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      subject: `${urgent ? "Short-notice cancellation" : "Cancelled"} — Order ${p.orderCode} — ${p.pickupDate}`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">Pickup Cancelled</h2>
          <p style="font-size:15px;color:#1a1a2e;margin:0 0 16px;">
            Order <strong style="font-family:monospace">${escapeHtml(p.orderCode)}</strong> was cancelled
            ${p.cancelledBy === "customer" ? "by the customer on the website" : "by staff"}.
          </p>
          <div style="background:${urgent ? "#FFFBEB" : "#F4F4F5"};border-left:3px solid ${urgent ? "#F59E0B" : "#D4D4D8"};padding:16px;margin:0 0 16px;border-radius:4px;">
            <p style="margin:0 0 4px;color:${urgent ? "#92400E" : "#4A4A4A"};font-size:12px;text-transform:uppercase;letter-spacing:0.04em;font-weight:700;">Notice given</p>
            <p style="margin:0;font-size:15px;color:#1a1a2e;font-weight:600;">${escapeHtml(label)}</p>
            ${urgent ? `<p style="margin:8px 0 0;font-size:13px;color:#92400E;">If a driver is already routed for this window, you may want to call them.</p>` : ""}
          </div>
          <table width="100%" cellpadding="6" cellspacing="0" style="font-size:14px;color:#4A4A4A;">
            <tr><td style="color:#6B7280;width:140px">Customer</td><td>${escapeHtml(p.customerName)} — ${escapeHtml(p.customerPhone)}</td></tr>
            <tr><td style="color:#6B7280">Was booked for</td><td>${escapeHtml(p.pickupDate)}${p.pickupTimeSlot ? `, ${escapeHtml(p.pickupTimeSlot)}` : ""}</td></tr>
            ${p.reason ? `<tr><td style="color:#6B7280">Reason given</td><td>${escapeHtml(p.reason)}</td></tr>` : ""}
            ${p.priceCad != null ? `<tr><td style="color:#6B7280">Order total</td><td>$${p.priceCad.toFixed(2)} CAD + HST${p.paid ? " — <strong style=\"color:#B45309\">ALREADY PAID, may need refunding</strong>" : ""}</td></tr>` : ""}
          </table>
          <a href="${SITE_URL}/admin?tab=orders&q=${encodeURIComponent(p.orderCode)}" style="display:inline-block;margin-top:16px;color:#ED1D24;">Open Admin Console →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — a failed owner alert must never fail the cancellation.
  }
}

export async function notifyOwnerOfLowRating(orderCode: string, rating: number) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      subject: `${rating}★ rating on order ${orderCode} — worth a follow-up`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">Low Rating Received</h2>
          <p style="font-size:14px;color:#4A4A4A;">Order <strong style="font-family:monospace">${escapeHtml(orderCode)}</strong> was rated <strong>${rating} out of 5</strong> by the customer. Might be worth reaching out.</p>
          <a href="${SITE_URL}/admin?tab=orders&q=${encodeURIComponent(orderCode)}" style="display:inline-block;margin-top:12px;color:#ED1D24;">Open Admin Console →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — never block the rating submission on a notification failure.
  }
}

// ─── Email helpers ────────────────────────────────────────────────────────────

async function sendBookingEmail(p: BookingNotificationPayload) {
  if (!resend) {
    await logNotification(p.orderId, "email", "booking_confirmed", "skipped");
    return;
  }
  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: p.customerEmail,
      replyTo: REPLY_TO,
      subject: `Booking confirmed — Order ${p.orderCode}`,
      html: buildBookingEmailHtml(p),
    });
    await logNotification(p.orderId, "email", "booking_confirmed", error ? "failed" : "sent", data?.id);
  } catch {
    await logNotification(p.orderId, "email", "booking_confirmed", "failed");
  }
}

async function sendStatusEmail(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  status: string,
  msg: { subject: string; body: string },
  note?: string | null
) {
  if (!resend) {
    await logNotification(orderId, "email", status, "skipped");
    return;
  }
  const body = note?.trim()
    ? `${msg.body}<br><br><strong>A note about your order:</strong><br>${escapeHtml(note.trim()).replace(/\n/g, "<br>")}`
    : msg.body;
  try {
    const { data, error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: customerEmail,
      replyTo: REPLY_TO,
      subject: `${msg.subject} — Order ${orderCode}`,
      html: buildStatusEmailHtml(customerName, orderCode, body, status),
    });
    await logNotification(orderId, "email", status, error ? "failed" : "sent", data?.id);
  } catch {
    await logNotification(orderId, "email", status, "failed");
  }
}

// ─── WhatsApp helpers (Twilio REST API — no SDK needed) ──────────────────────

// Customers type their phone as a plain 10-digit number ("4165551234", not
// "+14165551234") — the service area is entirely Ontario, Canada. Just
// stripping non-digits and prepending "+" drops the required NANP "1"
// country code, producing an invalid number that Twilio can't deliver to.
function toE164(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

// WhatsApp Business requires every business-initiated message (the customer
// never messages us first) to use a pre-approved Content Template — a
// freeform Body is rejected outright (Twilio error 63016). Each status maps
// to a Content SID from an approved template (see supabase/whatsapp-templates
// for the exact wording submitted); set once Meta approves each one.
const WHATSAPP_TEMPLATES: Record<string, string | undefined> = {
  booking_confirmed:  process.env.TWILIO_TEMPLATE_BOOKING_CONFIRMED,
  picked_up:          process.env.TWILIO_TEMPLATE_PICKED_UP,
  confirmed:          process.env.TWILIO_TEMPLATE_CONFIRMED,
  ready_for_delivery: process.env.TWILIO_TEMPLATE_READY_FOR_DELIVERY,
  delivered:          process.env.TWILIO_TEMPLATE_DELIVERED,
  cancelled:          process.env.TWILIO_TEMPLATE_CANCELLED,
  custom_note:        process.env.TWILIO_TEMPLATE_CUSTOM_NOTE,
  payment_received:   process.env.TWILIO_TEMPLATE_PAYMENT_RECEIVED,
  // Locker codes. Submitted as Utility templates — the approved wording is
  // recorded in supabase/whatsapp-templates/README.md, which exists precisely
  // because the wording of the eight templates above is written down nowhere.
  locker_dropoff:     process.env.TWILIO_TEMPLATE_LOCKER_DROPOFF,
  locker_ready:       process.env.TWILIO_TEMPLATE_LOCKER_READY,
};

async function sendBookingWhatsApp(p: BookingNotificationPayload) {
  await dispatchWhatsApp(p.orderId, p.customerPhone, "booking_confirmed", {
    "1": p.customerName,
    "2": p.orderCode,
    "3": formatService(p.serviceType),
    "4": `${formatDate(p.pickupDate)} · ${p.pickupTimeSlot}`,
    "5": p.pickupAddress,
  });
}

async function sendStatusWhatsApp(
  orderId: string,
  orderCode: string,
  customerName: string,
  customerPhone: string,
  status: string
) {
  // The optional discrepancy note (e.g. a stain that won't remove) doesn't
  // fit a fixed-slot approved template — it still goes out over email, which
  // has no such restriction.
  await dispatchWhatsApp(orderId, customerPhone, status, {
    "1": customerName,
    "2": orderCode,
  });
}

// Once per server instance — a warning on every send would just be noise.
let warnedAboutTestSender = false;

async function dispatchWhatsApp(orderId: string, phone: string, eventType: string, variables: Record<string, string>) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const from = process.env.TWILIO_WHATSAPP_NUMBER;
  const contentSid = WHATSAPP_TEMPLATES[eventType];
  // Auth can be Account SID + Auth Token (classic), or Account SID + a
  // scoped API Key SID/Secret — Twilio accepts either as HTTP Basic Auth
  // against the same endpoint. Prefer the API Key if both are set.
  const authUser = process.env.TWILIO_API_KEY_SID || sid;
  const authPass = process.env.TWILIO_API_KEY_SECRET || process.env.TWILIO_AUTH_TOKEN;

  if (!sid || !authUser || !authPass || !from || !contentSid) {
    // WhatsApp not configured yet, or this event's template isn't approved yet — skip silently
    await logNotification(orderId, "whatsapp", eventType, "skipped");
    return;
  }

  // Meta's free test senders live in the fictional +1 555 range and can only
  // reach a few numbers listed in advance in Meta's console. The site ran on
  // one for two months: most customers were silently rejected while the
  // sender reported ONLINE with a HIGH quality rating. Say so in the logs.
  if (isMetaTestNumber(from) && !warnedAboutTestSender) {
    warnedAboutTestSender = true;
    console.warn(
      `[whatsapp] Sending from ${from}, a Meta TEST number. Only phones pre-listed ` +
      `in Meta's console will receive anything. Set TWILIO_WHATSAPP_NUMBER to a ` +
      `registered WhatsApp sender to reach customers.`
    );
  }

  const to = phone.startsWith("whatsapp:") ? phone : `whatsapp:${toE164(phone)}`;

  // Twilio returns 201 when it ACCEPTS the message, not when WhatsApp
  // delivers it. Without this callback a message Meta rejects is still
  // logged "sent" — which is exactly how 142 undelivered messages sat in
  // the log looking fine from 24 Aug to 30 Oct. Twilio posts the real
  // outcome to /api/twilio/status, which corrects the row.
  const statusCallback = process.env.TWILIO_STATUS_CALLBACK_URL
    || `${SITE_ORIGIN}/api/twilio/status`;

  try {
    const params = new URLSearchParams({
      From: from,
      To: to,
      ContentSid: contentSid,
      ContentVariables: JSON.stringify(variables),
    });
    // Twilio rejects a non-https callback, so localhost dev just skips it.
    if (statusCallback.startsWith("https://")) params.set("StatusCallback", statusCallback);

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${Buffer.from(`${authUser}:${authPass}`).toString("base64")}`,
        },
        body: params.toString(),
      }
    );
    const data = await res.json();
    // "queued" rather than "sent": accepted by Twilio, delivery unknown
    // until the callback says otherwise. A rejection here is immediate and
    // carries Twilio's own error code, which is worth keeping.
    await logNotification(
      orderId,
      "whatsapp",
      eventType,
      res.ok ? "queued" : `failed${data?.code ? ` (${data.code})` : ""}`,
      data?.sid
    );
  } catch {
    await logNotification(orderId, "whatsapp", eventType, "failed");
  }
}

// ─── Notification log ─────────────────────────────────────────────────────────

// Best-effort audit trail — the notification_log table is optional (see
// supabase/schema.sql). If it hasn't been created in this environment yet,
// this must not throw and break the actual booking/status-update flow.
async function logNotification(
  orderId: string,
  channel: string,
  eventType: string,
  status: string,
  providerMessageId?: string
) {
  try {
    await getSupabaseAdmin().from("notification_log").insert({
      order_id: orderId,
      channel,
      event_type: eventType,
      status,
      provider_message_id: providerMessageId ?? null,
    });
  } catch {
    // No-op — logging is diagnostic only, never load-bearing.
  }
}

// ─── Formatting utilities ─────────────────────────────────────────────────────

// A pickup date is a calendar date ("2026-10-03"), not a moment in time, so it
// must never be run through a timezone conversion.
//
// The old version did exactly that: `new Date("2026-10-03T00:00:00")` has no
// timezone suffix, so it was parsed in the *server's* zone — UTC on Vercel —
// and then formatted for America/Toronto, which is 4–5 hours behind. Midnight
// UTC is 8pm the previous evening in Toronto, so every booking email and
// WhatsApp message announced the pickup **one day early**: an order booked for
// Saturday 3 October went out as "Friday, October 2" (reported by the client,
// 2026-10-04 — the booking itself was correct in the database all along).
//
// Building the date in UTC and formatting it in UTC keeps the calendar date
// exactly as the customer picked it.
function formatDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date; // never throw inside a notification
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-CA", {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function formatService(id: string) {
  return id.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

// ─── Email HTML templates ─────────────────────────────────────────────────────

function emailShell(content: string) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${BUSINESS_NAME}</title>
</head>
<body style="margin:0;padding:20px;background:#f0f4f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:#ED1D24;padding:28px 40px;text-align:center;">
            <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.3px;">${BUSINESS_NAME}</h1>
            <p style="margin:6px 0 0;color:rgba(255,255,255,0.75);font-size:13px;">Laundry &amp; Dry Cleaning · Canada</p>
          </td>
        </tr>
        <tr><td style="padding:32px 40px;">${content}</td></tr>
        <tr>
          <td style="padding:20px 40px;border-top:1px solid #eef0f2;text-align:center;">
            <p style="margin:0;color:#aaa;font-size:12px;">Questions? Reply to this email or WhatsApp us directly.</p>
            <p style="margin:8px 0 0;color:#ccc;font-size:11px;">© ${new Date().getFullYear()} ${BUSINESS_NAME}. All rights reserved.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildBookingEmailHtml(p: BookingNotificationPayload) {
  const content = `
    <h2 style="margin:0 0 6px;color:#1a1a2e;font-size:20px;">Booking Confirmed!</h2>
    <p style="margin:0 0 24px;color:#555;font-size:15px;line-height:1.5;">
      Hi ${escapeHtml(p.customerName)}, your pickup is all set. Here's everything you need to know:
    </p>

    <div style="background:#FBEEF1;border-radius:10px;padding:20px 24px;margin:0 0 24px;">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="padding:8px 0;color:#666;font-size:13px;vertical-align:top;">Order ID</td>
          <td style="padding:8px 0;text-align:right;font-family:monospace;font-size:16px;font-weight:700;color:#ED1D24;">${p.orderCode}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#666;font-size:13px;border-top:1px solid rgba(0,0,0,0.06);">Service</td>
          <td style="padding:8px 0;text-align:right;font-weight:600;font-size:14px;border-top:1px solid rgba(0,0,0,0.06);">${formatService(p.serviceType)}</td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#666;font-size:13px;border-top:1px solid rgba(0,0,0,0.06);vertical-align:top;">Pickup window</td>
          <td style="padding:8px 0;text-align:right;font-weight:600;font-size:14px;border-top:1px solid rgba(0,0,0,0.06);">${formatDate(p.pickupDate)}<br><span style="font-weight:400;color:#888;">${escapeHtml(p.pickupTimeSlot)}</span></td>
        </tr>
        <tr>
          <td style="padding:8px 0;color:#666;font-size:13px;border-top:1px solid rgba(0,0,0,0.06);">Address</td>
          <td style="padding:8px 0;text-align:right;font-weight:600;font-size:14px;border-top:1px solid rgba(0,0,0,0.06);">${escapeHtml(p.pickupAddress)}</td>
        </tr>
      </table>
    </div>

    <div style="border-left:3px solid #3FA796;background:#f7faf9;border-radius:0 8px 8px 0;padding:14px 16px;margin:0 0 28px;">
      <p style="margin:0;font-size:13px;color:#444;line-height:1.6;">
        <strong>What to do:</strong> Please have your laundry ready in a bag by your door before the pickup window starts.
        You'll receive a WhatsApp message and email at each step of the process.
      </p>
    </div>

    <a href="${SITE_URL}/order"
       style="display:block;background:#ED1D24;color:#ffffff;text-decoration:none;text-align:center;padding:14px 24px;border-radius:8px;font-weight:600;font-size:15px;">
      Track My Order →
    </a>`;

  return emailShell(content);
}

/**
 * The review ask, on the delivered email only.
 *
 * Why here rather than only on the tracking page: of 102 orders to 26 Dec
 * 2026, exactly ONE customer had left a rating. The rating card lives on
 * /order, which a customer opens while she is waiting — by the time the
 * laundry is back she has no reason to go there again. The delivered email
 * is the one moment she is both thinking about us and finished with us.
 *
 * NOT GATED, and it has to stay that way. Google's policy forbids soliciting
 * reviews selectively from the customers you believe are happy, so every
 * delivered order gets this same link regardless of anything we know about
 * how the order went. The support line below it is offered on exactly the
 * same terms — to everyone, unconditionally — which is what keeps it an
 * offer of help rather than a filter on who reaches Google.
 *
 * Email only. The WhatsApp side is a pre-approved Meta template and its
 * wording cannot be changed from here; see supabase/whatsapp-templates.
 */
function reviewAskHtml(): string {
  if (!GOOGLE_REVIEWS.writeReviewUrl) return "";
  return `
    <div style="margin-top:28px;padding-top:24px;border-top:1px solid #ececec;">
      <p style="margin:0 0 6px;color:#161616;font-size:15px;font-weight:700;">How did we do?</p>
      <p style="margin:0 0 16px;color:#555;font-size:14px;line-height:1.55;">Reviews are how most new customers find us. If you have a minute, we would be very grateful for one.</p>
      <a href="${GOOGLE_REVIEWS.writeReviewUrl}"
         style="display:inline-block;background:#ffffff;border:2px solid #ED1D24;color:#ED1D24;text-decoration:none;padding:11px 22px;border-radius:8px;font-weight:700;font-size:14px;">
        Leave a Google review
      </a>
      <p style="margin:16px 0 0;color:#888;font-size:13px;line-height:1.55;">Anything not right? Reply to this email or call <a href="tel:${CONTACT.phoneHref}" style="color:#ED1D24;text-decoration:none;font-weight:600;">${CONTACT.phone}</a> and we will put it right.</p>
    </div>`;
}

function buildStatusEmailHtml(customerName: string, orderCode: string, bodyText: string, status?: string) {
  const content = `
    <p style="margin:0 0 16px;color:#555;font-size:15px;line-height:1.5;">Hi ${escapeHtml(customerName)},</p>
    <p style="margin:0 0 24px;color:#1a1a2e;font-size:16px;line-height:1.6;font-weight:500;">${bodyText}</p>
    <p style="margin:0 0 28px;color:#888;font-size:13px;">Order: <span style="font-family:monospace;font-weight:700;color:#ED1D24;">${orderCode}</span></p>
    <a href="${SITE_URL}/order"
       style="display:block;background:#ED1D24;color:#ffffff;text-decoration:none;text-align:center;padding:14px 24px;border-radius:8px;font-weight:600;font-size:15px;">
      Track My Order →
    </a>${status === "delivered" ? reviewAskHtml() : ""}`;

  return emailShell(content);
}

// ── Locker housekeeping ─────────────────────────────────────────────────────

/**
 * The nightly reconciliation's findings, to the owner.
 *
 * Only sent when something is actually wrong. A door stuck busy is invisible
 * otherwise: it looks identical to a working one and simply stops being
 * offered, so a six-door bank quietly becomes a five-door bank.
 */
export async function notifyOwnerOfLockerTrouble(report: {
  stale: Array<{
    compartment: string; building: string; city: string;
    state: string; hoursStuck: number; orderId: string | null;
  }>;
  orphaned: Array<{ compartment: string; state: string }>;
  expired: Array<{ orderId: string; purpose: string; expiredAt: string }>;
}) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;

  const staleRows = report.stale.map(s => `
    <tr>
      <td style="padding:6px;border-bottom:1px solid #eee"><strong>${escapeHtml(s.compartment)}</strong></td>
      <td style="padding:6px;border-bottom:1px solid #eee">${escapeHtml(s.building)}, ${escapeHtml(s.city)}</td>
      <td style="padding:6px;border-bottom:1px solid #eee">${escapeHtml(s.state.replace(/_/g, " "))}</td>
      <td style="padding:6px;border-bottom:1px solid #eee">${s.hoursStuck}h</td>
    </tr>`).join("");

  const sections: string[] = [];

  if (report.stale.length) {
    sections.push(`
      <h3 style="margin:24px 0 8px;font-size:15px;color:#161616">Doors busy for more than a day (${report.stale.length})</h3>
      <p style="margin:0 0 10px;color:#6B7280;font-size:13px;">Someone should look at these in person. Nothing has been freed automatically — a door that really does hold a customer's clothes must not be opened to the next person.</p>
      <table width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;color:#4A4A4A;border-collapse:collapse;">
        <tr style="text-align:left;color:#6B7280;font-size:12px;">
          <th style="padding:6px">Door</th><th style="padding:6px">Where</th><th style="padding:6px">State</th><th style="padding:6px">Stuck</th>
        </tr>
        ${staleRows}
      </table>`);
  }

  if (report.orphaned.length) {
    sections.push(`
      <h3 style="margin:24px 0 8px;font-size:15px;color:#161616">Doors marked busy with no order attached (${report.orphaned.length})</h3>
      <p style="margin:0 0 10px;color:#6B7280;font-size:13px;">This should not happen. Most likely an order was deleted while it still held a door. These are safe to free from the run board once the door is confirmed empty.</p>
      <p style="margin:0;font-family:monospace;font-size:13px;color:#4A4A4A;">${report.orphaned.map(o => escapeHtml(o.compartment)).join(" · ")}</p>`);
  }

  if (report.expired.length) {
    sections.push(`
      <h3 style="margin:24px 0 8px;font-size:15px;color:#161616">Customers whose code has expired (${report.expired.length})</h3>
      <p style="margin:0 0 10px;color:#6B7280;font-size:13px;">Their code no longer opens the door. They need a fresh one from the run board, or a phone call. Generating a replacement spends one credit.</p>
      <p style="margin:0;font-family:monospace;font-size:13px;color:#4A4A4A;">${report.expired.map(e => `${escapeHtml(e.purpose)} · ${escapeHtml(e.orderId.slice(0, 8))}`).join("<br>")}</p>`);
  }

  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      subject: `Locker check — ${report.stale.length} door${report.stale.length === 1 ? "" : "s"} need a look`,
      html: `
        <div style="font-family:sans-serif;max-width:620px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 4px">Locker check</h2>
          <p style="margin:0 0 8px;color:#6B7280;font-size:13px;">Last night's look at every busy door.</p>
          ${sections.join("")}
          <a href="${SITE_URL}/admin/run" style="display:inline-block;margin-top:24px;color:#ED1D24;font-weight:600;">Open the run board →</a>
        </div>
      `,
    });
  } catch {
    // Best-effort — a failed report must not fail the cron.
  }
}

/**
 * The credit balance is running down.
 *
 * Raised from the booking and run-board paths, never from a timer: the
 * Codelocks licence forbids scheduled requests, and a person started those.
 * Deduplicated in the service so a quiet morning of bookings does not send
 * six identical warnings.
 */
export async function notifyOwnerOfLowLockerCredit(p: {
  balance: number;
  threshold: number;
}) {
  const adminEmail = process.env.ADMIN_NOTIFICATION_EMAIL;
  if (!adminEmail || !resend) return;
  const ordersLeft = Math.floor(p.balance / 2);
  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to: adminEmail,
      subject: `Locker credits low — ${p.balance} left (about ${ordersLeft} orders)`,
      html: `
        <div style="font-family:sans-serif;max-width:560px;margin:auto;padding:24px;">
          <h2 style="color:#ED1D24;margin:0 0 16px">Locker credits are running down</h2>
          <p style="margin:0 0 16px;color:#4A4A4A;font-size:15px;line-height:1.6;">
            <strong>${p.balance} credits left.</strong> Each order spends two — one code for the drop off and one for the return — so that is about
            <strong>${ordersLeft} more order${ordersLeft === 1 ? "" : "s"}</strong>.
          </p>
          <p style="margin:0 0 16px;color:#4A4A4A;font-size:15px;line-height:1.6;">
            At zero, no code can be issued in any building. A customer standing at the locker would get nothing, so please top up in the Codelocks portal before then.
          </p>
          <p style="margin:0;color:#8C8C8C;font-size:13px;">You will not get this again for 12 hours, even if more orders come in.</p>
        </div>
      `,
    });
  } catch {
    // Best-effort.
  }
}
