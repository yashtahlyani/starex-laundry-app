import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser } from "@/lib/adminAuth";
import { LockerService } from "@/lib/services/locker.service";

export const dynamic = "force-dynamic";

/**
 * Staff overrides on one door. Staff only.
 *
 * WHY THIS HAS TO EXIST. The lock has no wiring and no radio, so it can never
 * report that a door was opened. Every state transition in the system is a
 * human saying so. That means the board WILL drift — somebody forgets to tap
 * "collected", a resident books and never turns up, a driver loads the wrong
 * door. Without a way to correct it, a bank decays into one where the software
 * believes every door is busy and every resident finds them locked, and the
 * only fix is a developer with database access.
 *
 * So: "free" hands a door back whatever the software thought, and
 * "out_of_service" takes one off the board for a flat battery or a jam. Both
 * are logged against the staff member who did it, because an override that
 * leaves no trace is how a door quietly goes missing for a week.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { state?: "free" | "out_of_service"; reason?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }

  if (body.state !== "free" && body.state !== "out_of_service") {
    return NextResponse.json({ error: "state must be 'free' or 'out_of_service'" }, { status: 400 });
  }

  // UUID-shaped or nothing: this id goes straight into a query.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json({ error: "Invalid compartment id" }, { status: 400 });
  }

  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 200) : undefined;

  try {
    const lockers = new LockerService(getSupabaseAdmin());
    if (body.state === "free") {
      await lockers.forceFree({ compartmentId: params.id, actor: admin.email ?? "admin", reason });
      return NextResponse.json({ ok: true, message: "Door is free again." });
    }
    await lockers.setOutOfService({ compartmentId: params.id, actor: admin.email ?? "admin", reason });
    return NextResponse.json({ ok: true, message: "Door taken out of service." });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Could not update the door" }, { status: 500 });
  }
}
