import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser } from "@/lib/adminAuth";
import { LockerService, LockerFullError, NotALockerOrderError } from "@/lib/services/locker.service";
import { sendLockerCode } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * The driver's actions on one locker order.
 *
 * Staff only. Four actions, and the credit cost of each is the thing to know
 * before changing anything here:
 *
 *   collect  — he opened the door with the lock's MASTER CODE and took the
 *              bag. No API call, no credit. The door goes straight back to the
 *              pool, which is what lets a 6-door bank carry ~6 orders a day
 *              instead of 3.
 *   return   — he put the clean laundry in whichever door is free. SPENDS ONE
 *              CREDIT, and messages her the new door and code.
 *   resend   — she lost the message. Reads the stored code. Spends NOTHING.
 *   collected — she has taken her laundry; the door is free again. Free.
 *
 * `resend` never regenerates, and that is not a style preference. Asking
 * Codelocks again with identical parameters returns THE SAME DIGITS and still
 * spends a credit, so a regenerating resend would look flawless in testing and
 * quietly bill $0.26 every time support pressed it, with no symptom until the
 * statement arrived.
 *
 * The Master code appears nowhere in this file, in the database, or in any
 * environment variable. It is the driver's, held on the lock and in his head.
 * A master code in a table is a master key to every door in every building.
 */

type Action = "collect" | "return" | "resend" | "collected";

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const actor = admin.email ?? "admin";

  let body: { action?: Action; size?: string; reason?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  const action = body.action;
  if (!action || !["collect", "return", "resend", "collected"].includes(action)) {
    return NextResponse.json(
      { error: "action must be one of: collect, return, resend, collected" },
      { status: 400 },
    );
  }

  const db = getSupabaseAdmin();
  const orderCode = params.code.trim().toUpperCase();

  const { data: order } = await db
    .from("orders")
    .select("id, code, customer_name, email, phone, locker_site_id, locker_compartment_id")
    .eq("code", orderCode)
    .maybeSingle();

  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (!order.locker_site_id) {
    return NextResponse.json({ error: `Order ${orderCode} was not booked at a locker` }, { status: 409 });
  }

  const lockers = new LockerService(db);

  try {
    switch (action) {
      // ── He opened it with the Master code and took the bag ───────────────
      case "collect": {
        const { releasedLabel } = await lockers.collectFromLocker({ orderId: order.id, actor });
        return NextResponse.json({
          ok: true,
          released: releasedLabel,
          message: releasedLabel
            ? `${releasedLabel} is free again — the bag is with you.`
            : "That order was not holding a door.",
        });
      }

      // ── Clean laundry back in, new code to her ───────────────────────────
      case "return": {
        const issued = await lockers.issueReturnCode({
          orderId: order.id,
          preferKind: body.size === "small" ? "bag" : "hanging",
        });

        // Awaited: on Vercel the execution environment can freeze the instant
        // the response is sent, so an un-awaited send would go out only
        // sometimes. A send failure must not lose the code either — the
        // driver's screen shows it, and resend reads it back from storage.
        await sendLockerCode({
          orderId: order.id,
          orderCode: order.code,
          customerName: order.customer_name,
          customerEmail: order.email,
          customerPhone: order.phone,
          building: issued.site.building,
          compartment: issued.compartmentLabel,
          code: issued.code,
          validUntil: issued.validUntil,
          purpose: "pickup",
          stub: issued.stub,
        }).catch(() => { /* recoverable: the code is stored and resendable */ });

        return NextResponse.json({
          ok: true,
          compartment: issued.compartmentLabel,
          // Returned so the driver can read it off his phone and type it at
          // the keypad to lock the door he just loaded.
          code: issued.code,
          validUntil: issued.validUntil.toISOString(),
          stub: issued.stub,
          message: `Type ${issued.code} at ${issued.compartmentLabel} to lock it. ${order.customer_name.split(" ")[0]} has been sent the same code.`,
        });
      }

      // ── She lost the message. Free. ──────────────────────────────────────
      case "resend": {
        const stored = await lockers.currentCode(order.id);
        if (!stored?.code) {
          return NextResponse.json({
            error: "No stored code for this order — it needs reissuing, which costs a credit.",
            needsReissue: true,
          }, { status: 409 });
        }

        const site = await lockers.findSiteById(order.locker_site_id);
        const purpose = (await lockers.storedCode(order.id, "pickup")) ? "pickup" : "dropoff";

        await sendLockerCode({
          orderId: order.id,
          orderCode: order.code,
          customerName: order.customer_name,
          customerEmail: order.email,
          customerPhone: order.phone,
          building: site?.building ?? "your building",
          compartment: stored.compartmentLabel ?? "your locker",
          code: stored.code,
          validUntil: stored.validUntil,
          purpose,
          stub: stored.stub,
        });
        await lockers.logResend(order.id, actor, purpose);

        return NextResponse.json({
          ok: true,
          resent: true,
          compartment: stored.compartmentLabel,
          message: `Code ending ${stored.last2 ?? "??"} resent by WhatsApp and email. No credit spent.`,
        });
      }

      // ── She has her laundry ──────────────────────────────────────────────
      case "collected": {
        await lockers.completePickup({ orderId: order.id, actor });
        return NextResponse.json({ ok: true, message: "Door released." });
      }
    }
  } catch (err: any) {
    if (err instanceof LockerFullError) {
      return NextResponse.json({
        error: `Every locker at ${err.site.building} is in use — nowhere to put this order. Deliver to the door instead, or wait for a collection to free one up.`,
        lockerFull: true,
      }, { status: 409 });
    }
    if (err instanceof NotALockerOrderError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: err?.message ?? "Locker action failed" }, { status: 500 });
  }
}
