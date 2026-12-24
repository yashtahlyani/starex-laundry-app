import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { BookingService } from "@/lib/services/booking.service";
import { PLANS } from "@/lib/pricing";
import { enqueueBookingConfirmation } from "@/lib/queue/notification.queue";
import { notifyOwnerOfNewOrder, sendLockerCode, notifyOwnerOfLowLockerCredit } from "@/lib/notifications";
import { describeSource } from "@/lib/attribution";
import { checkRateLimit, clientIp } from "@/lib/redis/rateLimit";
import { isValidProofPath, PROOF_BUCKET } from "@/lib/lockerProof";
import { preferredCompartment } from "@/lib/lockers";
import { getAdminUser } from "@/lib/adminAuth";
import {
  isCustomerBlocked, getClosedWindows, isWindowClosed,
  BLOCKED_CUSTOMER_MESSAGE, CLOSED_WINDOW_MESSAGE,
} from "@/lib/availability";
import { LockerService, LockerFullError, LOW_CREDIT_THRESHOLD } from "@/lib/services/locker.service";
import { getBalance } from "@/lib/codelocks";
import type { CompartmentKind } from "@/lib/repositories/locker.repository";

export const dynamic = "force-dynamic";

const stripBOM = (s: string) => s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;

// Vercel functions run in UTC, but pickup dates/windows are always meant in
// Eastern time (the service area is Brampton & Mississauga) — comparing
// against the server's raw UTC clock would reject or allow the wrong slots
// by several hours depending on time of year.
function nowInToronto(): { dateStr: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find(p => p.type === t)!.value;
  return {
    dateStr: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")) + Number(get("minute")) / 60,
  };
}

type BookingRequest = {
  service: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  date: string;
  timeSlot: string;
  notes?: string;
  // The itemized estimate the customer was shown before confirming, so staff
  // can see what they expected to pay. Client-supplied and therefore
  // untrusted: it is recorded for humans to read, never used to price or
  // charge anything — the real amount is still set by staff after weigh-in.
  estimateNote?: string;
  stripeCustomerId?: string;
  stripePaymentMethodId?: string;
  cardBrand?: string;
  cardLast4?: string;
  // How the visitor arrived (see lib/attribution.ts). Client-supplied and
  // therefore untrusted — only ever shown to staff, never acted on.
  source?: { source?: string; medium?: string; campaign?: string; landedOn?: string };
  // Set when the resident came from the QR code on a locker bank. Untrusted
  // like everything else here: the slug is re-resolved against the database
  // below, and an unknown or inactive slug is simply not a locker booking. It
  // is what authorises waiving the minimum, so it is never taken on the
  // client's word — see lib/lockers.ts on why that matters.
  lockerSlug?: string;
  // Rough order size from the booking form, used to prefer a tall hanging bay
  // over a cubby. A preference only: a refusal is worse than the wrong size.
  size?: string;
  // Set by the booking form when the basket holds bedding, a rug or a heavy
  // coat (see selectionHasBulkyItem). Advisory, like `size`: it only moves
  // the order to the front of the queue for the tall bay.
  bulky?: boolean;
  // The customer's estimated weight, when she used the weight picker. Same
  // use and same trust level as `size`.
  weightLbs?: number;
  // Storage path of the drop-off photo, from POST /api/lockers/proof.
  // REQUIRED on a locker booking: "after uploading the image only the
  // codelock will be generated" (owner, 24 Dec 2026). Untrusted — the shape
  // is pinned by isValidProofPath and the object's existence is confirmed
  // against storage before a credit is spent.
  dropoffPhotoPath?: string;
};

/**
 * Thrown when the drop-off photo's path is well formed but no such object is
 * in the bucket. A sentinel rather than a plain Error so the locker catch can
 * keep the message already written for the customer instead of replacing it
 * with the generic "we couldn't issue your code" -- the two situations need
 * different words, and only one of them is our fault.
 */
class ProofMissingError extends Error {
  constructor() {
    super("drop-off photo not found in storage");
    this.name = "ProofMissingError";
  }
}

export async function POST(req: NextRequest) {
  // Staff taking an order over the phone or at the counter come through the
  // same endpoint as a customer (per client, 2026-11-09: "give Admin the
  // right to create a new booking with email ID provided by the customers").
  // One code path means the validation, the order code, the confirmation
  // email and the owner alert can never drift apart from the public form.
  //
  // Two things differ for staff, and only two:
  //  - no rate limit. It exists to stop a bot booking vans; an owner working
  //    through a morning of phone orders is not that, and the same cap once
  //    locked him out of his own console on cancellations.
  //  - they may book a window that has already started today. They are on
  //    the phone with the customer and know where the van actually is.
  const staff = await getAdminUser();

  if (!staff) {
    const allowed = await checkRateLimit(`rate:book:${clientIp(req)}`, 10, 3600);
    if (!allowed) return NextResponse.json({ error: "Too many bookings from this connection — please try again later" }, { status: 429 });
  }

  const cookieStore = cookies();
  const supabase = createServerClient(
    stripBOM(process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""),
    stripBOM(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""),
    { cookies: { getAll: () => cookieStore.getAll() } }
  );
  // Signing in is optional — guests can book with just their contact details.
  const { data: { user } } = await supabase.auth.getUser();

  let body: BookingRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const { service, name, email, phone, address, date, timeSlot, notes, estimateNote, stripeCustomerId, stripePaymentMethodId, cardBrand, cardLast4, source, lockerSlug, size, bulky, weightLbs, dropoffPhotoPath } = body;
  if (!service || !name || !email || !phone || !address || !date || !timeSlot) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }
  if (!PLANS.some((p) => p.id === service)) {
    return NextResponse.json({ error: "Unknown service" }, { status: 400 });
  }
  if (name.length > 120 || email.length > 254 || phone.length > 40 || address.length > 300 ||
      date.length > 20 || timeSlot.length > 40 || (notes?.length ?? 0) > 1000 ||
      (estimateNote?.length ?? 0) > 800) {
    return NextResponse.json({ error: "One or more fields are too long" }, { status: 400 });
  }
  // Mirrors the client-side checks in app/book/page.tsx — the UI form can't be
  // trusted alone since this endpoint is reachable directly (curl, bots), and a
  // garbage email/phone/date here means a driver gets dispatched for nothing.
  if (!/^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email.trim())) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }
  if (phone.replace(/\D/g, "").length < 10) {
    return NextResponse.json({ error: "Enter a valid phone number" }, { status: 400 });
  }
  if (address.trim().length < 8) {
    return NextResponse.json({ error: "Enter a full pickup address" }, { status: 400 });
  }
  // ── The drop-off photo gate ───────────────────────────────────────────────
  //
  // "After uploading the image only the codelock will be generated" (owner,
  // 24 Dec 2026). Checked here, with the other field validation and BEFORE
  // the order row is written, rather than down in the locker block where the
  // code is actually issued.
  //
  // The ordering is the whole point. Failing later would leave a real order
  // in the database with a real customer attached, no door and no code -- a
  // doorstep pickup she never asked for, at a building whose lobby the driver
  // may not be able to enter. Refusing the submit outright leaves her on the
  // form with her details still typed in, which is recoverable.
  //
  // Only locker bookings are gated. A doorstep pickup has no locker to
  // photograph and must not be made harder by a feature that is not about it.
  if (lockerSlug && !isValidProofPath(dropoffPhotoPath)) {
    return NextResponse.json(
      { error: "Please add a photo of your bag before booking the locker." },
      { status: 400 },
    );
  }

  // Form-filling bots paste the same string into every text field. One got
  // through on 19 Nov as "Jack Stefen", with a throwaway email address in
  // the address box and the shop's own published phone number scraped off
  // the website — the owner cancelled it, reasonably assuming it was a test.
  //
  // Both checks below are things no real booking can trip: a pickup address
  // is never an email address, and never the customer's own email. Deliberately
  // narrow — a sloppier rule (say, demanding a digit) would start refusing
  // real people at "Unit B, Maple Plaza", and a refused real booking costs
  // far more than a cancelled fake one.
  const addressLooksLikeEmail = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(address.trim());
  if (addressLooksLikeEmail || address.trim().toLowerCase() === email.trim().toLowerCase()) {
    return NextResponse.json({ error: "Enter the street address we should collect from" }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) {
    return NextResponse.json({ error: "Invalid pickup date" }, { status: 400 });
  }
  // "Past" means past in Toronto, where the vans actually drive — not in UTC,
  // which is where this function runs. Comparing against a UTC midnight meant
  // that between 8pm and midnight Eastern the server already considered it
  // tomorrow, and would reject a legitimate booking made this evening.
  // ISO dates compare correctly as plain strings, so no Date object is needed.
  const nowET = nowInToronto();
  if (date < nowET.dateStr) {
    return NextResponse.json({ error: "Pickup date can't be in the past" }, { status: 400 });
  }
  // Same-day bookings can't select a pickup window that's already started —
  // mirrors the slot filtering in app/book/page.tsx (Eastern time, matching
  // the service area, not the server's UTC clock).
  if (nowET.dateStr === date && !staff) {
    const slotStartHour = { "8:00 AM": 8, "11:00 AM": 11, "2:00 PM": 14, "5:00 PM": 17 }[timeSlot.split(" – ")[0]];
    if (slotStartHour != null && slotStartHour <= nowET.hour) {
      return NextResponse.json({ error: "That pickup window has already started today — please choose a later window or another date" }, { status: 400 });
    }
  }

  // ── The two owner-controlled gates ────────────────────────────────────────
  // Staff are exempt from both. They are on the phone with the person and can
  // see what the website cannot: that the customer has turned up with cash,
  // or that the van is free on a day the calendar says closed. A gate staff
  // cannot override is a gate they work around by not using the system.
  if (!staff) {
    const blocked = await isCustomerBlocked(email, phone);
    if (blocked.blocked) {
      return NextResponse.json({ error: BLOCKED_CUSTOMER_MESSAGE }, { status: 403 });
    }

    const { windows } = await getClosedWindows();
    if (isWindowClosed(windows, date, timeSlot)) {
      return NextResponse.json({ error: CLOSED_WINDOW_MESSAGE }, { status: 409 });
    }
  }

  try {
    const db = getSupabaseAdmin();

    // Whose account this order belongs to.
    //
    // For a customer booking themselves it is simply their own session. For
    // a staff-created order it must NOT be the signed-in session, or the
    // order would be filed under the owner's own account and show up in his
    // "my orders" instead of the customer's. Staff orders attach to the
    // customer's profile when their email already has one, and otherwise to
    // nobody — exactly like a guest booking, which still reaches them by
    // email and order code.
    let ownerUserId: string | null = user?.id ?? null;
    if (staff) {
      ownerUserId = null;
      const { data: match } = await db
        .from("profiles")
        .select("id")
        .ilike("email", email.trim())
        .limit(1);
      if (match?.length) ownerUserId = match[0].id;
    }

    // Appended rather than stored separately: notes already surface in the
    // admin drawer, the CSV export and the order's own status history, so the
    // estimate lands everywhere staff already look. Combined length is bounded
    // by the two caps checked above.
    // Staff-created orders are labelled as such, so months later nobody has to
    // guess why an order has no card and no online trail.
    //
    // Hoisted out of the call so the locker branch further down can append to
    // it without re-reading the row — appending to a value it never read is
    // how a note that staff need silently loses the part before it.
    const orderNotes = [
      staff ? `Booked by staff (${staff.email ?? "admin"})` : null,
      notes?.trim(),
      estimateNote?.trim(),
    ].filter(Boolean).join(" — ") || undefined;

    const bookingService = new BookingService(db);
    const result = await bookingService.createBooking({
      userId: ownerUserId,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      address: address.trim(),
      service,
      date,
      timeSlot,
      notes: orderNotes,
      stripeCustomerId,
      stripePaymentMethodId,
      cardBrand,
      cardLast4,
    });

    // Awaited (not fire-and-forget): on Vercel, the function's execution
    // environment can freeze the instant the response is sent, killing any
    // still-in-flight promise — an un-awaited notification here would send
    // *sometimes*, depending on how fast Resend happened to respond. A
    // notification failure still can't fail the booking itself, so each
    // call is wrapped so it can never throw past this point.
    const notificationPayload = {
      orderId: result.orderId,
      orderCode: result.orderCode,
      customerName: name.trim(),
      customerEmail: email.trim().toLowerCase(),
      customerPhone: phone.trim(),
      serviceType: service,
      pickupDate: date,
      pickupTimeSlot: timeSlot,
      pickupAddress: address.trim(),
      // Arrives from the browser and lands in an HTML email, so it's capped
      // and stripped of angle brackets here as well as being escaped at render.
      source: describeSource(source as any).replace(/[<>]/g, "").slice(0, 120),
    };
    await Promise.allSettled([
      enqueueBookingConfirmation(notificationPayload),
      notifyOwnerOfNewOrder(notificationPayload),
    ]);

    // ── Locker bookings: allocate a door and issue the resident's code ─────
    //
    // Runs only when lockerSlug is set, so an ordinary doorstep booking takes
    // exactly the path it took before this block existed.
    //
    // This is the one call in the system that spends a Codelocks credit, and
    // it is here rather than on a timer because the API licence requires every
    // request to be "on-demand, human originated" — a person pressing Confirm
    // is what makes this permitted. See lib/codelocks.ts.
    //
    // A failure here never fails the booking. The order is real, the address
    // recorded is the building and suite, and a driver can reach her door; all
    // that is lost is the locker, so she is told that and staff follow up. An
    // order thrown away because a lock supplier had a bad minute would be a
    // far worse outcome than a doorstep collection nobody asked for.
    let locker: {
      compartment: string; kind: CompartmentKind; code: string;
      validUntil: string; building: string; stub: boolean; preview: boolean;
    } | null = null;
    let lockerError: string | null = null;

    if (lockerSlug) {
      const lockerService = new LockerService(db);
      try {
        // Live banks for everyone. A bank that is not switched on yet is
        // reachable only by staff, so the journey can be walked end to end
        // before a sign goes on a wall - without that, the booking step, the
        // one most worth checking, falls back to a doorstep pickup and the
        // person reviewing it never sees a door number or a code at all.
        let site = await lockerService.findSite(lockerSlug);
        let previewBooking = false;
        if (!site && staff) {
          site = await lockerService.findSite(lockerSlug, { includeInactive: true });
          previewBooking = !!site;
        }

        if (!site) {
          lockerError = "We couldn't find that locker bank, so we've booked a doorstep pickup instead.";
        } else {
          // ── Attach the photo before anything is spent ──────────────────
          //
          // The path was shape-checked at the top of this route, which proves
          // it is a string this system could have produced -- not that it is
          // one this system did produce. A real object has to be behind it,
          // or the gate is decorative: a caller could post any well-formed
          // UUID path and get a code with no photo at all.
          //
          // The row is written BEFORE the code is issued, on purpose. If the
          // insert fails we have spent nothing; if it were written after, a
          // Codelocks success followed by a database failure would leave a
          // live code on a door with no evidence attached, which is precisely
          // the situation the photo exists to prevent.
          const proofPath = dropoffPhotoPath as string;
          const { data: proofFile } = await db.storage
            .from(PROOF_BUCKET)
            .list("pending", { search: proofPath.slice("pending/".length), limit: 1 });

          const stored = proofFile?.[0];
          if (!stored) {
            lockerError = "We couldn't find the photo you uploaded, so we've booked a doorstep pickup instead. Please call us and we'll sort the locker out.";
            throw new ProofMissingError();
          }

          await db.from("locker_proof_photos").insert({
            order_id: result.orderId,
            purpose: "dropoff",
            storage_path: proofPath,
            content_type: (stored.metadata as { mimetype?: string } | null)?.mimetype ?? "image/jpeg",
            bytes: (stored.metadata as { size?: number } | null)?.size ?? 0,
            uploaded_by: "customer",
          });

          // Which door. The owner's rule, 24 Dec 2026: over 20 lb, or a
          // blanket or anything else bulky, takes the tall cabinet rather
          // than a cubby. preferredCompartment() holds the thresholds; this
          // stays a preference, and the allocator still hands over the other
          // size rather than refusing a booking.
          const preference = preferredCompartment({
            size,
            weightLbs,
            hasBulkyItem: bulky === true,
            serviceId: service,
          });

          const issued = await lockerService.issueDropoffCode({
            site,
            orderId: result.orderId,
            preferKind: preference.kind as CompartmentKind,
          });
          locker = {
            compartment: issued.compartmentLabel,
            kind: issued.compartmentKind,
            code: issued.code,
            validUntil: issued.validUntil.toISOString(),
            building: site.building,
            stub: issued.stub,
            preview: previewBooking,
          };
          await db.from("orders")
            .update({
              locker_site_id: site.id,
              // A test order has to be obvious in the list, not inferred from
              // the building name. Appended to orderNotes rather than
              // replacing it, so the staff note and the estimate survive.
              ...(previewBooking
                ? {
                    notes: ["PREVIEW TEST ORDER - not a real customer", orderNotes]
                      .filter(Boolean).join(" - ").slice(0, 2000),
                  }
                : {}),
            })
            .eq("id", result.orderId);

          // Both channels, always. The success screen shows the code too, but
          // she will close that tab and then stand at the bank two hours later
          // needing it — so it has to exist somewhere she can find it again.
          // Awaited, because on Vercel the function can freeze the instant the
          // response is sent and an un-awaited send would go out *sometimes*.
          await sendLockerCode({
            orderId: result.orderId,
            orderCode: result.orderCode,
            customerName: name.trim(),
            customerEmail: email.trim().toLowerCase(),
            customerPhone: phone.trim(),
            building: site.building,
            compartment: issued.compartmentLabel,
            code: issued.code,
            validUntil: issued.validUntil,
            purpose: "dropoff",
            stub: issued.stub,
          }).catch(() => { /* she still has the code on screen */ });

          // A credit was just spent. The owner may never open the run board,
          // so this is the one path guaranteed to notice the balance falling.
          // Free (utility plane) and started by a person booking, so it is
          // within the API licence where a scheduled check would not be.
          try {
            const balance = await getBalance();
            if (await lockerService.shouldWarnLowCredit(balance)) {
              await notifyOwnerOfLowLockerCredit({ balance: balance!, threshold: LOW_CREDIT_THRESHOLD });
            }
          } catch { /* her booking is done; a warning is not worth failing it */ }
        }
      } catch (err: any) {
        if (err instanceof ProofMissingError) {
          // lockerError was already written where the photo was looked for,
          // and says something true and specific. Leave it alone.
        } else {
          lockerError = err instanceof LockerFullError
            ? "Every locker in your building is in use right now, so we've booked a doorstep pickup instead — we'll call to agree a time."
            : "We couldn't issue your locker code just now. Your booking is confirmed and we'll contact you shortly with your door and code.";
        }
        // Staff need to see this on the order itself, not only in a log: this
        // is an order whose customer is expecting a locker and has not got one.
        try {
          // The X-Request-Id is the only reference Codelocks Support can trace
          // a NetCode request by, and it exists for exactly this conversation.
          // Written onto the order because by the time anyone investigates,
          // the log line is gone and the order is what they are looking at.
          const ref = err?.requestId ? ` [req ${err.requestId}]` : "";
          const codeRef = err?.code ? ` [${err.code}]` : "";
          await db.from("orders").update({
            notes: [orderNotes, `LOCKER NOT ISSUED${codeRef}: ${err?.message ?? "unknown error"}${ref}`]
              .filter(Boolean).join(" — ").slice(0, 2000),
          }).eq("id", result.orderId);
        } catch { /* the message to the customer matters more than the note */ }
      }
    }

    return NextResponse.json({ ...result, locker, lockerError }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ error: err.message ?? "Failed to create booking" }, { status: 500 });
  }
}
