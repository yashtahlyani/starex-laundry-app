import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { OrderService } from "@/lib/services/order.service";
import { checkRateLimit, clientIp } from "@/lib/redis/rateLimit";
import { LockerService } from "@/lib/services/locker.service";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  // This endpoint returns customer PII for anyone holding the order code, so
  // throttle lookups to keep the code space from being enumerable.
  const allowed = await checkRateLimit(`rate:track:${clientIp(req)}`, 30, 300);
  if (!allowed) return NextResponse.json({ error: "Too many requests — try again in a few minutes" }, { status: 429 });

  const orderCode = params.code.trim().toUpperCase();
  const service = new OrderService(getSupabaseAdmin());
  const order = await service.getOrderWithHistory(orderCode);
  if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

  // Locker orders carry their door and code, so the tracking page is where she
  // finds them again after closing the booking tab — which she will, hours
  // before she actually walks down to the bank.
  //
  // This READS the stored code. It never asks Codelocks, which would spend a
  // credit every time she refreshed the page. The endpoint is already rate
  // limited above because it returns PII for anyone holding the order code,
  // and that limit now covers a live door code too.
  let locker: {
    building: string; compartment: string | null; code: string | null;
    validUntil: string; purpose: "dropoff" | "pickup"; stub: boolean;
  } | null = null;

  if ((order as any).locker_site_id) {
    try {
      const db = getSupabaseAdmin();
      const lockers = new LockerService(db);
      const site = await lockers.findSiteById((order as any).locker_site_id);
      const pickup = await lockers.storedCode((order as any).id, "pickup");
      const stored = pickup ?? await lockers.storedCode((order as any).id, "dropoff");
      if (site && stored) {
        locker = {
          building: site.building,
          compartment: stored.compartmentLabel,
          code: stored.code,
          validUntil: stored.validUntil.toISOString(),
          purpose: pickup ? "pickup" : "dropoff",
          stub: stored.stub,
        };
      }
    } catch {
      // Her order still tracks fine without the locker card.
    }
  }

  return NextResponse.json({ order, locker });
}
