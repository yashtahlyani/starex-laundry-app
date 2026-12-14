import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";

export const dynamic = "force-dynamic";

/**
 * Every live locker location, with how many doors are free right now.
 *
 * Public and unauthenticated: this is the "where are the lockers" list the
 * owner asked for, read by the homepage entry, the /lockers directory and the
 * building pages. It returns nothing that identifies a resident and nothing
 * that addresses a lock — no access-right uuid, no time code, no random id.
 *
 * Returns an empty list rather than an error when the tables do not exist yet,
 * so the homepage entry simply stays hidden until the migration is applied and
 * a building is switched on. A half-built feature must not break the site it
 * is being added to.
 */
export async function GET() {
  try {
    const service = new LockerService(getSupabaseAdmin());
    const availability = await service.listAvailability();

    return NextResponse.json({
      sites: availability.map(({ site, free, total, freeByKind }) => ({
        slug: site.slug,
        building: site.building,
        address: site.address,
        city: site.city,
        kind: site.kind,
        accessNote: site.access_note,
        noMinimum: site.waive_minimum,
        free,
        total,
        freeByKind,
      })),
    });
  } catch {
    // Tables absent, or Supabase unreachable. Either way there is nothing to
    // show and nothing to say — the locker entry is simply not there.
    return NextResponse.json({ sites: [] });
  }
}
