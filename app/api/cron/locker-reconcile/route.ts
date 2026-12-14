import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { notifyOwnerOfLockerTrouble } from "@/lib/notifications";

export const dynamic = "force-dynamic";

/**
 * The nightly look at every busy door.
 *
 * A door is meant to be busy for a few hours: she fills it, the driver empties
 * it the next morning. One that has been busy for a day has a story behind it
 * — she never came, the driver walked past it, or a state change failed
 * between the lock opening and our row being written. Nobody finds out on
 * their own, because a stuck door looks exactly like a working one; it just
 * quietly stops being offered to anyone, and the bank shrinks by one.
 *
 * WHAT THIS DELIBERATELY DOES NOT DO
 *
 *   It never calls Codelocks. The API licence forbids automated or scheduled
 *   requests, and this runs on a timer, so neither the locks nor the credit
 *   balance are read here. The balance warning is raised from the booking and
 *   driver-board paths instead, where a person started the request.
 *
 *   It never frees a door. Freeing one that a customer has in fact filled
 *   would hand her clothes to a stranger, which is far worse than a door that
 *   sits idle for a day. It reports, a human decides.
 */
export async function GET(req: NextRequest) {
  // Vercel Cron sends `Authorization: Bearer ${CRON_SECRET}`. With no secret
  // set, refuse rather than run open — this endpoint describes which doors
  // hold someone's laundry, and the first deploy must not leak that while
  // somebody gets round to setting the variable.
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const lockers = new LockerService(getSupabaseAdmin());
    const report = await lockers.reconcile();

    const findings =
      report.stale.length + report.orphaned.length + report.expired.length;

    // Silence when there is nothing wrong. A nightly "all fine" email trains
    // the owner to delete it unread, and then the one that matters goes too.
    if (findings > 0) {
      await notifyOwnerOfLockerTrouble(report);
    }

    return NextResponse.json({ ok: true, findings, report });
  } catch (err) {
    console.error("[locker-reconcile]", err);
    return NextResponse.json({ error: "Reconciliation failed" }, { status: 500 });
  }
}
