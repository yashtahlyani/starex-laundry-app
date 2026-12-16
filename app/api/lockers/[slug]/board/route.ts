import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser } from "@/lib/adminAuth";
import { LockerService, LOW_CREDIT_THRESHOLD } from "@/lib/services/locker.service";
import { notifyOwnerOfLowLockerCredit } from "@/lib/notifications";
import { getBalance, isConfigured } from "@/lib/codelocks";

export const dynamic = "force-dynamic";

/**
 * The driver's board for one bank. Staff only.
 *
 * Unlike the public site endpoint this does carry the customer's name and
 * phone, and the compartment ids the action endpoint needs. It still never
 * returns `dev_access_right_uuid`, `time_code` or `random_id` — those address
 * and secure a real door, and nothing in a browser has any use for them.
 *
 * The credit balance rides along because a zero balance is a total outage in
 * every building at once, and the driver is the person who finds out first. It
 * is on the utility plane, so reading it costs no credits. Fetched on page
 * load only — the API licence forbids polling it on a timer.
 */
export async function GET(_req: NextRequest, { params }: { params: { slug: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const lockers = new LockerService(getSupabaseAdmin());
    // Inactive included: the caller is already past getAdminUser() above, and
    // a bank being set up is precisely the one staff need the board for.
    const site = await lockers.findSite(params.slug, { includeInactive: true });
    if (!site) return NextResponse.json({ error: "No such locker bank" }, { status: 404 });

    const board = await lockers.runBoard(site.id);

    // Never let a Codelocks hiccup take the driver's board down with it: he
    // can still work every door without knowing the balance.
    let credits: number | null = null;
    try { credits = await getBalance(); } catch { /* board matters more */ }

    // The board warns the driver on screen, but he is not the person who tops
    // up. Opening the board is a human-started request, so reading the balance
    // and mailing the owner off the back of it is within the API licence in a
    // way a nightly cron would not be. Deduplicated in the service.
    try {
      if (await lockers.shouldWarnLowCredit(credits)) {
        await notifyOwnerOfLowLockerCredit({ balance: credits!, threshold: LOW_CREDIT_THRESHOLD });
      }
    } catch { /* never block the board on a warning */ }

    return NextResponse.json({
      site: {
        slug: site.slug, building: site.building,
        address: site.address, city: site.city, accessNote: site.access_note,
        // The board is the one screen that looks completely live whether or
        // not the bank is, because every button on it works. It has to say so.
        active: site.active,
      },
      ...board,
      credits,
      codelocksConfigured: isConfigured(),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Could not load the board" }, { status: 500 });
  }
}
