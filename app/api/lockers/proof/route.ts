import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { checkRateLimit, clientIp } from "@/lib/redis/rateLimit";
import {
  PROOF_BUCKET, PROOF_PENDING_PREFIX, PROOF_MAX_BYTES,
  extensionForImage, sniffImageType,
} from "@/lib/lockerProof";

/**
 * Upload the drop-off photo that unlocks the code.
 *
 * Asked for by the owner, 24 Dec 2026: "at last of the booking page there
 * should be an option of upload image ... proof in case he claims of stealing
 * or smth ... after uploading the image only the codelock will be generated."
 *
 * WHY THIS IS UNAUTHENTICATED
 *
 * It has to run before the order exists. The booking route creates the order
 * and only then asks Codelocks for a code, so a photo that gates the code has
 * to be in hand before the form is submitted -- which means before there is
 * an order id, a customer row, or anything to authenticate against. The
 * booking payload then carries the returned path, and the server re-validates
 * it before it spends a credit.
 *
 * The cost of that is an endpoint a stranger can post images to, so the three
 * things that actually matter are enforced here rather than assumed:
 *
 *   - RATE LIMITED per IP. Ten an hour is four more than a six-door bank can
 *     take in a day, and far below anything that could fill a bucket.
 *   - SIZE CAPPED before the bytes are read into memory where the header
 *     allows, and again after. A phone photo is 2-5 MB; 8 is generous.
 *   - SNIFFED, not trusted. `Content-Type` is whatever the client typed. A
 *     bucket that accepts image/* on the client's word accepts an HTML file
 *     labelled image/png, and that file is then served from our storage
 *     domain. The first bytes decide, not the header.
 *
 * Objects land under a `pending/` prefix with a random name and are attached
 * to an order by the booking route. An orphan -- someone who uploads and never
 * books -- is a few hundred kilobytes in a private bucket, which is a much
 * better failure than refusing a real customer her code.
 */

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const allowed = await checkRateLimit(`rate:locker-proof:${clientIp(req)}`, 10, 3600);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many uploads — please wait a little and try again." },
      { status: 429 },
    );
  }

  // Cheap rejection before anything is buffered.
  const declaredLength = Number(req.headers.get("content-length") ?? 0);
  if (declaredLength && declaredLength > PROOF_MAX_BYTES * 1.1) {
    return NextResponse.json(
      { error: "That photo is too large. Please send one under 8 MB." },
      { status: 413 },
    );
  }

  let file: File | null = null;
  try {
    const form = await req.formData();
    const candidate = form.get("photo");
    if (candidate instanceof File) file = candidate;
  } catch {
    return NextResponse.json({ error: "We couldn't read that upload." }, { status: 400 });
  }

  if (!file || file.size === 0) {
    return NextResponse.json({ error: "No photo was attached." }, { status: 400 });
  }
  if (file.size > PROOF_MAX_BYTES) {
    return NextResponse.json(
      { error: "That photo is too large. Please send one under 8 MB." },
      { status: 413 },
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());

  // The header is a claim; the bytes are the fact.
  const sniffed = sniffImageType(bytes);
  if (!sniffed) {
    return NextResponse.json(
      { error: "That file isn't a photo. Please upload a JPEG, PNG, WebP or HEIC image." },
      { status: 415 },
    );
  }

  const path = `${PROOF_PENDING_PREFIX}${randomUUID()}.${extensionForImage(sniffed)}`;

  const { error } = await getSupabaseAdmin()
    .storage
    .from(PROOF_BUCKET)
    .upload(path, bytes, {
      contentType: sniffed,
      // Never overwrite. These are evidence, and a path that can be replaced
      // is evidence that can be swapped after a dispute has started.
      upsert: false,
      cacheControl: "private, max-age=0",
    });

  if (error) {
    // The bucket is created by supabase/2026-12-24-locker-hours-and-proof.sql.
    // Until that is applied this fails, and it must fail loudly rather than
    // letting the booking proceed as though a photo had been stored.
    console.error("[locker-proof] upload failed:", error.message);
    return NextResponse.json(
      { error: "We couldn't save that photo. Please try again, or call us." },
      { status: 502 },
    );
  }

  return NextResponse.json({ path, contentType: sniffed, bytes: bytes.length });
}
