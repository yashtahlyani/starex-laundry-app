import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";

export const dynamic = "force-dynamic";

/**
 * One locker bank: the building, and which doors are free.
 *
 * Read by the building page and by the booking form when it arrives with
 * ?locker=<slug> and needs to confirm the slug is real before promising a
 * resident there is no minimum order.
 *
 * Door identity is deliberately narrow — label, size, free. The columns that
 * address and secure a real lock (dev_access_right_uuid, time_code,
 * random_id) are filtered out in LockerService.siteDoors() and must never
 * reach a browser.
 */
export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  try {
    const service = new LockerService(getSupabaseAdmin());
    const site = await service.findSite(params.slug);
    if (!site) {
      return NextResponse.json({ error: "No locker bank at that address" }, { status: 404 });
    }

    const doors = await service.siteDoors(site.id);
    const free = doors.filter(d => d.free);

    return NextResponse.json({
      slug: site.slug,
      building: site.building,
      address: site.address,
      city: site.city,
      kind: site.kind,
      accessNote: site.access_note,
      noMinimum: site.waive_minimum,
      doors,
      free: free.length,
      total: doors.length,
      freeByKind: {
        hanging: free.filter(d => d.kind === "hanging").length,
        bag: free.filter(d => d.kind === "bag").length,
      },
    });
  } catch {
    return NextResponse.json({ error: "No locker bank at that address" }, { status: 404 });
  }
}
