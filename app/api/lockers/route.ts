import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { getAdminUser } from "@/lib/adminAuth";
import { describeLockerHours, isLockerOpenNow } from "@/lib/lockers";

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

    // Live banks for everyone. If there are none, a signed-in member of staff
    // sees the ones being set up instead, flagged, so the homepage entry and
    // the directory can be reviewed before a customer ever meets them. An
    // anonymous visitor still gets an empty list and sees nothing at all.
    let availability = await service.listAvailability();
    let preview = false;
    if (availability.length === 0 && (await getAdminUser())) {
      availability = await service.listAvailability({ includeInactive: true });
      preview = availability.length > 0;
    }

    // Banks the owner wants listed as coming soon. Served alongside the live
    // ones rather than from a second endpoint, because every consumer that
    // wants one wants the other in the same render, and two fetches would
    // mean the directory flashing a "no locations" state while the second
    // one lands.
    //
    // Kept in a SEPARATE array, not merged with a flag. A coming-soon site
    // has no doors and cannot be booked, and a caller that forgot to check
    // the flag would offer one. Separation makes that mistake unavailable
    // rather than merely discouraged.
    let announced: Awaited<ReturnType<LockerService["listAnnounced"]>> = [];
    try {
      announced = await service.listAnnounced();
    } catch {
      // Column not there yet (migration 2026-12-24 unapplied). The live list
      // is the part that matters; coming-soon is decoration.
    }

    return NextResponse.json({
      preview,
      sites: availability.map(({ site, free, total, freeByKind }) => ({
        slug: site.slug,
        building: site.building,
        address: site.address,
        city: site.city,
        kind: site.kind,
        accessNote: site.access_note,
        noMinimum: site.waive_minimum,
        hours: describeLockerHours(site),
        openNow: isLockerOpenNow(site),
        free,
        total,
        freeByKind,
      })),
      comingSoon: announced.map(site => ({
        building: site.building,
        city: site.city,
        kind: site.kind,
        // Needed even before the bank opens: the homepage and the directory
        // only promise "no minimum order" when every bank they are listing
        // actually waives it, coming-soon ones included.
        noMinimum: site.waive_minimum,
        hours: describeLockerHours(site),
        expectedLiveOn: site.expected_live_on,
      })),
    });
  } catch {
    // Tables absent, or Supabase unreachable. Either way there is nothing to
    // show and nothing to say — the locker entry is simply not there.
    return NextResponse.json({ sites: [], comingSoon: [], preview: false });
  }
}
