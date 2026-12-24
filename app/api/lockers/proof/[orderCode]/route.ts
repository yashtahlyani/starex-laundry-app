import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getAdminUser } from "@/lib/adminAuth";
import { PROOF_BUCKET } from "@/lib/lockerProof";

/**
 * The drop-off photos for one order, as short-lived signed URLs.
 *
 * Staff only. The photos are the reason the bucket is private: they are taken
 * inside residential lobbies, they show the contents of someone's laundry
 * bag, and a public bucket is a URL space anyone can walk. Nothing here is
 * ever served to a customer.
 *
 * Signed for ten minutes. Long enough to look at a photo while someone is on
 * the phone disputing an order, short enough that a URL pasted into a chat
 * thread or a support ticket stops working before it is read by anyone it was
 * not meant for.
 *
 * WHY THIS EXISTS AT ALL. Without it the photos are write-only: collected
 * from every customer, stored forever, and never viewable by the one person
 * who would need them. That is the worst of both worlds — the privacy cost of
 * holding them with none of the benefit, and it is the state this feature
 * would have shipped in if the upload route had been built on its own.
 */

export const dynamic = "force-dynamic";

const SIGNED_URL_SECONDS = 600;

export async function GET(
  _req: NextRequest,
  { params }: { params: { orderCode: string } },
) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Not authorised" }, { status: 401 });

  const code = params.orderCode.trim().toUpperCase().slice(0, 32);
  if (!/^[A-Z]{2,4}-\d{4,8}$/.test(code)) {
    return NextResponse.json({ error: "Unknown order" }, { status: 404 });
  }

  const db = getSupabaseAdmin();

  const { data: order } = await db
    .from("orders")
    .select("id, code")
    .eq("code", code)
    .maybeSingle();
  if (!order) return NextResponse.json({ error: "Unknown order" }, { status: 404 });

  const { data: rows, error } = await db
    .from("locker_proof_photos")
    .select("id, purpose, storage_path, content_type, bytes, uploaded_by, created_at")
    .eq("order_id", order.id)
    .order("created_at", { ascending: true });

  if (error) {
    // Migration not applied. Say so rather than implying the order has no
    // photo — "none on file" and "we cannot look" are different answers, and
    // only one of them should end a dispute.
    return NextResponse.json(
      { error: "The locker proof table isn't set up yet.", photos: [] },
      { status: 503 },
    );
  }

  const photos = await Promise.all(
    (rows ?? []).map(async (row) => {
      const { data: signed } = await db
        .storage
        .from(PROOF_BUCKET)
        .createSignedUrl(row.storage_path, SIGNED_URL_SECONDS);
      return {
        id: row.id,
        purpose: row.purpose,
        contentType: row.content_type,
        bytes: row.bytes,
        uploadedBy: row.uploaded_by,
        takenAt: row.created_at,
        // Null when the row survives but the object is gone, which is itself
        // worth seeing on the screen rather than rendering a broken image.
        url: signed?.signedUrl ?? null,
      };
    }),
  );

  return NextResponse.json({ order: order.code, photos, expiresInSeconds: SIGNED_URL_SECONDS });
}
