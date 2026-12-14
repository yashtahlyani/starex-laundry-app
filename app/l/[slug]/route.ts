import { NextRequest, NextResponse } from "next/server";

/**
 * The QR target printed on the sign beside each locker bank.
 *
 * Short on purpose: fewer characters makes a sparser QR with larger modules,
 * which survives being printed small, laminated, and scuffed by a year of
 * lobby traffic far better than a dense one encoding a long URL.
 *
 * It redirects to the building page rather than straight into the booking
 * form. She is standing in front of the bank, so the first thing worth
 * showing her is that this is the right building and that a door is actually
 * free — finding out the bank is full after filling in a form is the worst
 * version of this product.
 *
 * `/book?locker=<slug>` stays supported as the older alias: it is in the
 * building deck and may already be printed on signs.
 */
export function GET(req: NextRequest, { params }: { params: { slug: string } }) {
  const slug = params.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  return NextResponse.redirect(new URL(`/lockers/${slug}`, req.url), 307);
}
