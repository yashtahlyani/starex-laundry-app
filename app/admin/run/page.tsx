import Link from "next/link";
import { requireAdmin } from "@/lib/adminAuth";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import LockerRunBoard from "@/components/LockerRunBoard";
import Logo from "@/components/Logo";
import { MapPin, ArrowLeft } from "lucide-react";

/**
 * The driver's run. One bank per screen.
 *
 * Separate from /admin rather than another tab on it, because the person using
 * this is standing in a lobby on a phone with a bag in one hand, and /admin is
 * a desk tool with tables in it. Different job, different screen.
 */
export const dynamic = "force-dynamic";

export default async function RunPage({
  searchParams,
}: { searchParams: { site?: string } }) {
  await requireAdmin();

  const lockers = new LockerService(getSupabaseAdmin());
  let sites: Awaited<ReturnType<typeof lockers.listAvailability>> = [];
  // Inactive banks included deliberately. This page is behind requireAdmin,
  // and a bank is set up, seeded and walked through before its sign goes on
  // the wall - a board that only shows live banks is empty for exactly the
  // person doing that work.
  try { sites = await lockers.listAvailability({ includeInactive: true }); } catch { /* shown below */ }

  // One bank is the common case and picking from a list of one is friction, so
  // it opens straight into it.
  const chosen = searchParams.site
    ? sites.find(s => s.site.slug === searchParams.site)
    : sites.length === 1 ? sites[0] : undefined;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="border-b border-gray-100 bg-white px-4 py-4">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <Logo />
          <Link href="/admin" className="flex items-center gap-1.5 text-sm font-semibold text-gray-500">
            <ArrowLeft size={14} /> Admin
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">Locker run</h1>

        {sites.length === 0 && (
          <div className="mt-5 rounded-2xl border border-gray-100 bg-white p-6">
            <p className="font-semibold text-gray-900">No locker banks are live yet</p>
            <p className="mt-2 text-sm leading-relaxed text-gray-500">
              Add a building to <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs">locker_sites</code>,
              add its doors to <code className="rounded bg-gray-100 px-1.5 py-0.5 text-xs">locker_compartments</code>,
              record each lock&rsquo;s access right and random ID at install, then set the site active.
            </p>
          </div>
        )}

        {!chosen && sites.length > 1 && (
          <div className="mt-5 space-y-3">
            <p className="text-sm text-gray-500">Pick a bank.</p>
            {sites.map(({ site, free, total }) => (
              <Link
                key={site.slug}
                href={`/admin/run?site=${site.slug}`}
                className="flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-white p-5"
              >
                <div>
                  <p className="font-bold text-gray-900">{site.building}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
                    <MapPin size={13} /> {site.city}
                  </p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${
                  free === 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                  {free} of {total} free
                </span>
              </Link>
            ))}
          </div>
        )}

        {chosen && (
          <>
            <div className="mt-2 mb-5">
              <p className="text-lg font-semibold text-gray-900">{chosen.site.building}</p>
              <p className="flex items-center gap-1.5 text-sm text-gray-500">
                <MapPin size={13} /> {chosen.site.address}
              </p>
              {chosen.site.access_note && (
                <p className="mt-1 text-sm text-gray-400">{chosen.site.access_note}</p>
              )}
              {sites.length > 1 && (
                <Link href="/admin/run" className="mt-2 inline-block text-xs font-semibold text-gray-400">
                  ← another bank
                </Link>
              )}
            </div>
            <LockerRunBoard slug={chosen.site.slug} />
          </>
        )}
      </main>
    </div>
  );
}
