import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { getAdminUser } from "@/lib/adminAuth";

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

    // A bank that is not live is invisible to customers and visible to staff,
    // so the booking form can be walked end to end before the sign goes up.
    let site = await service.findSite(params.slug);
    let preview = false;
    if (!site && (await getAdminUser())) {
      site = await service.findSite(params.slug, { includeInactive: true });
      preview = !!site;
    }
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
      preview,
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
