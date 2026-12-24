import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";

const BASE = SITE_ORIGIN;
const now = new Date();

/**
 * Rebuilt hourly rather than pinned at deploy time.
 *
 * A building is switched on from the database with no deploy -- that was the
 * point of moving the banks out of a constant -- and a sitemap frozen at the
 * last build would not mention it until something unrelated shipped. An hour
 * is far below the rate Google recrawls a sitemap of this size, and it costs
 * one cached query an hour.
 */
export const revalidate = 3600;

/**
 * Live locker banks, one URL each.
 *
 * These are the pages nobody in this market has: a page that answers "laundry
 * locker in my building" by name. They are worth indexing the day they switch
 * on, and they cannot be listed statically because a building goes live from
 * the database with no deploy.
 *
 * ONLY LIVE BANKS. A coming-soon bank is readable in the directory but its own
 * page 404s by design -- it has no doors and cannot be booked -- so listing it
 * here would feed Google a sitemap full of 404s.
 *
 * Wrapped: a sitemap that throws takes out the whole file, and the seventeen
 * static URLs below matter more than the locker ones. A database blip costs
 * the bank pages a crawl, not the site its sitemap.
 */
async function liveLockerUrls(): Promise<MetadataRoute.Sitemap> {
  try {
    // listAvailability() is the live-banks-only read; it is what /api/lockers
    // serves the public, so the sitemap cannot drift from the directory.
    const live = await new LockerService(getSupabaseAdmin()).listAvailability();
    return live.map(({ site }) => ({
      url: `${BASE}/lockers/${site.slug}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [
    { url: BASE,                          lastModified: now, changeFrequency: "weekly",  priority: 1.0 },
    { url: `${BASE}/book`,                lastModified: now, changeFrequency: "weekly",  priority: 0.95 },
    { url: `${BASE}/services`,            lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${BASE}/pricing`,             lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${BASE}/dry-cleaning-brampton`,      lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${BASE}/laundry-service-brampton`,   lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${BASE}/dry-cleaning-mississauga`,   lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${BASE}/laundry-service-mississauga`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    // The locker directory. Ranked above /offer because "laundry locker
    // <area>" is a query nobody local is answering, and this page answers it
    // for coming-soon areas as well as live banks.
    { url: `${BASE}/lockers`,             lastModified: now, changeFrequency: "daily",   priority: 0.85 },
    ...(await liveLockerUrls()),
    { url: `${BASE}/offer`,               lastModified: now, changeFrequency: "weekly",  priority: 0.8  },
    { url: `${BASE}/monthly`,             lastModified: now, changeFrequency: "monthly", priority: 0.75 },
    { url: `${BASE}/how-it-works`,        lastModified: now, changeFrequency: "monthly", priority: 0.75 },
    { url: `${BASE}/about`,               lastModified: now, changeFrequency: "monthly", priority: 0.65 },
    { url: `${BASE}/faq`,                 lastModified: now, changeFrequency: "monthly", priority: 0.65 },
    { url: `${BASE}/contact`,             lastModified: now, changeFrequency: "monthly", priority: 0.7  },
    { url: `${BASE}/order`,               lastModified: now, changeFrequency: "weekly",  priority: 0.6  },
    { url: `${BASE}/terms`,               lastModified: now, changeFrequency: "yearly",  priority: 0.3  },
    { url: `${BASE}/privacy`,             lastModified: now, changeFrequency: "yearly",  priority: 0.3  },
    { url: `${BASE}/refund-policy`,       lastModified: now, changeFrequency: "yearly",  priority: 0.3  },
  ];
}
