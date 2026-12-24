import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { MapPin, Shirt, ShoppingBag, Lock, Clock } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { getAdminUser } from "@/lib/adminAuth";
import type { LockerSiteRow } from "@/lib/repositories/locker.repository";
import { PHONE, PHONE_HREF, MINIMUM_ORDER } from "@/lib/pricing";
import { describeLockerHours, isLockerOpenNow } from "@/lib/lockers";
import LockerNoMinimumModal from "@/components/LockerNoMinimumModal";

/**
 * One locker bank — the page a resident lands on from the QR code on the sign.
 *
 * Its job, in order: confirm she is at the right building, show her a door is
 * actually free, and send her into booking. Finding out the bank is full after
 * filling in a form is the worst version of this product, so availability
 * comes before the form, not after it.
 */
export const dynamic = "force-dynamic";

const NAV_H = 72;

type Door = { label: string; kind: "hanging" | "bag"; free: boolean; outOfService: boolean };

/**
 * Loads the bank, and tells the page whether it is only visible because a
 * member of staff is signed in.
 *
 * A bank is built, seeded and walked through before its sign goes on the
 * wall, and until then `active` is false, so nothing on the site shows it.
 * That is right for customers and useless for the person who has to approve
 * it. Staff therefore see an inactive bank, clearly marked; a customer
 * hitting the same URL still gets a 404.
 */
async function load(slug: string): Promise<
  { site: LockerSiteRow; doors: Door[]; preview: boolean } | null
> {
  try {
    const service = new LockerService(getSupabaseAdmin());

    const live = await service.findSite(slug);
    if (live) return { site: live, doors: (await service.siteDoors(live.id)) as Door[], preview: false };

    // Not live. Only now is it worth asking who is looking.
    const admin = await getAdminUser();
    if (!admin) return null;

    const draft = await service.findSite(slug, { includeInactive: true });
    if (!draft) return null;
    return { site: draft, doors: (await service.siteDoors(draft.id)) as Door[], preview: true };
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const found = await load(params.slug);
  if (!found) return { title: "Locker not found" };
  const { site } = found;
  return {
    title: `Laundry Locker — ${site.building}`,
    // The no-minimum clause follows this bank's own waive_minimum. A search
    // result is a promise too, and it is the one a resident sees before any
    // of the page's own wording.
    description: site.waive_minimum
      ? `Drop your laundry in the Starex locker bank at ${site.building}, ${site.address}. No minimum order, free pickup and delivery, and the same code opens your door when it comes back clean.`
      : `Drop your laundry in the Starex locker bank at ${site.building}, ${site.address}. Free pickup and delivery, and the same code opens your door when it comes back clean.`,
    alternates: { canonical: `/lockers/${site.slug}` },
  };
}

export default async function LockerSitePage({ params }: { params: { slug: string } }) {
  const found = await load(params.slug);
  if (!found) notFound();

  const { site, doors, preview } = found;
  const free = doors.filter(d => d.free);
  const full = free.length === 0 && doors.length > 0;

  return (
    <div style={{ paddingTop: NAV_H, background: "#FFFFFF", minHeight: "70vh" }}>
      {/* The no-minimum popup, on the page the QR code lands on. Only where
          the waiver actually applies: it was promised to residents of
          buildings whose managers approved the bank, and a retail host has
          not necessarily been given the same deal, so this reads the site's
          own flag rather than assuming. */}
      {site.waive_minimum && <LockerNoMinimumModal building={site.building} />}

      {/* Staff-only. A customer never reaches this page while the bank is
          inactive - load() returns null for them and the route 404s. */}
      {preview && (
        <div style={{
          background: "#161616", color: "#ffffff", padding: "10px 24px",
          fontFamily: "Poppins, sans-serif", fontSize: "0.8125rem", fontWeight: 600,
          textAlign: "center", letterSpacing: "-0.01em",
        }}>
          Preview - this bank is not live. Customers cannot see this page.
        </div>
      )}
      <section style={{ padding: "56px 0 24px" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 24px" }}>
          <Link href="/lockers" style={{
            fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.8125rem",
            color: "var(--brand)", textDecoration: "none",
          }}>
            ← All locker locations
          </Link>

          <h1 style={{
            fontFamily: "Poppins, sans-serif", fontWeight: 700,
            fontSize: "clamp(1.75rem, 4.5vw, 2.5rem)", lineHeight: 1.15,
            margin: "16px 0 10px", color: "#111",
          }}>
            {site.building}
          </h1>

          <p style={{
            fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", color: "#666",
            margin: "0 0 6px", display: "flex", alignItems: "center", gap: 7,
          }}>
            <MapPin size={15} style={{ color: "var(--brand)", flexShrink: 0 }} aria-hidden />
            {site.address}
          </p>

          {site.access_note && (
            <p style={{
              fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
              color: "#888", margin: "0 0 4px", paddingLeft: 22,
            }}>
              {site.access_note}
            </p>
          )}

          {/* When she can get in. This is the page she lands on from the QR
              code on the sign, which means she may well be reading it while
              standing in the lobby at ten past eight — so "Closed now" has to
              be on it before the booking form is, not after. Renders nothing
              when the hours are unrecorded; a guess here is worse than a gap. */}
          {(() => {
            const hours = describeLockerHours(site);
            if (!hours) return null;
            const open = isLockerOpenNow(site);
            return (
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", color: "#666",
                margin: "10px 0 0", display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap",
              }}>
                <Clock size={15} style={{ color: "var(--brand)", flexShrink: 0 }} aria-hidden />
                {hours}
                {open !== null && (
                  <span style={{
                    fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.6875rem",
                    letterSpacing: "0.04em", textTransform: "uppercase",
                    padding: "3px 9px", borderRadius: 999,
                    background: open ? "#F1F8F2" : "#FFF4F1",
                    color: open ? "#2E7D32" : "#B4532A",
                  }}>
                    {open ? "Open now" : "Closed now"}
                  </span>
                )}
              </p>
            );
          })()}
        </div>
      </section>

      {/* ── Availability ─────────────────────────────────────────────────── */}
      <section style={{ padding: "16px 0 8px" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 24px" }}>
          <div style={{
            border: `1px solid ${full ? "#F3D5D1" : "#ECECEC"}`,
            background: full ? "#FFF8F7" : "#FFFFFF",
            borderRadius: 16, padding: "24px 22px",
          }}>
            <div style={{
              display: "flex", alignItems: "baseline", justifyContent: "space-between",
              gap: 12, flexWrap: "wrap", marginBottom: 18,
            }}>
              <h2 style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.0625rem",
                margin: 0, color: "#111",
              }}>
                Doors right now
              </h2>
              <span style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.8125rem",
                color: full ? "#C0392B" : "#2E7D32",
              }}>
                {doors.length === 0
                  ? "Being fitted"
                  : full
                    ? "All doors in use"
                    : `${free.length} of ${doors.length} free`}
              </span>
            </div>

            {doors.length > 0 && (
              <div style={{
                display: "grid", gap: 10,
                gridTemplateColumns: "repeat(auto-fill, minmax(104px, 1fr))",
              }}>
                {doors.map(door => <DoorTile key={door.label} door={door} />)}
              </div>
            )}

            {/* A full bank is a real and frequent state with six doors and a
                48h cycle, so it gets a real answer rather than a dead end. */}
            {full && (
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
                lineHeight: 1.7, color: "#8A4B42", margin: "18px 0 0",
              }}>
                Every door here is holding an order. They free up as we deliver, usually
                within a day &mdash; or book a doorstep pickup instead and we&rsquo;ll come
                to you. Call <a href={PHONE_HREF} style={{ color: "var(--brand)", fontWeight: 600 }}>{PHONE}</a>{" "}
                if you need it collected today.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── The action ───────────────────────────────────────────────────── */}
      <section style={{ padding: "28px 0 80px" }}>
        <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 24px" }}>
          {full || doors.length === 0 ? (
            <Link href="/book" style={{
              display: "block", textAlign: "center",
              fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1rem",
              border: "1.5px solid #DDD", color: "#111",
              padding: "16px 24px", borderRadius: 999, textDecoration: "none",
            }}>
              Book a doorstep pickup instead
            </Link>
          ) : (
            <>
              <Link href={`/book?locker=${site.slug}`} style={{
                display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.0625rem",
                background: "var(--brand)", color: "#FFFFFF",
                padding: "18px 24px", borderRadius: 999, textDecoration: "none",
              }}>
                <Lock size={18} aria-hidden />
                Book &amp; get my locker code
              </Link>
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem",
                color: "#888", textAlign: "center", margin: "14px 0 0", lineHeight: 1.65,
              }}>
                Takes about a minute. Your door number and code appear as soon as you confirm
                &mdash; nothing to wait for.
              </p>
            </>
          )}

          {site.waive_minimum && (
            <p style={{
              fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
              lineHeight: 1.7, color: "#555", margin: "26px 0 0", textAlign: "center",
            }}>
              <strong style={{ color: "#111" }}>No minimum order at this locker</strong> &mdash;
              even one shirt is fine. Doorstep pickups still start at ${MINIMUM_ORDER.standardCad}.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * One door.
 *
 * The copy says "Free" and "In use" rather than "Unlocked"/"Locked", which
 * would be accurate and actively misleading: in NetCode Public mode a *free*
 * door is the unlocked one. Describing state in lock terms would have her
 * pulling on occupied doors looking for the open one.
 */
function DoorTile({ door }: { door: Door }) {
  const Icon = door.kind === "hanging" ? Shirt : ShoppingBag;
  const tone = door.outOfService
    ? { bg: "#F7F7F7", border: "#EAEAEA", text: "#AAA", label: "Service" }
    : door.free
      ? { bg: "#F1F8F2", border: "#D7EADB", text: "#2E7D32", label: "Free" }
      : { bg: "#FAFAFA", border: "#ECECEC", text: "#999", label: "In use" };

  return (
    <div style={{
      border: `1px solid ${tone.border}`, background: tone.bg,
      borderRadius: 12, padding: "14px 10px", textAlign: "center",
    }}>
      <Icon size={16} style={{ color: tone.text }} aria-hidden />
      <p style={{
        fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1rem",
        margin: "6px 0 2px", color: door.free ? "#111" : "#999",
      }}>
        {door.label}
      </p>
      <p style={{
        fontFamily: "Kodchasan, sans-serif", fontSize: "0.75rem",
        margin: 0, color: tone.text,
      }}>
        {tone.label}
      </p>
      <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        {door.kind === "hanging" ? "Hanging compartment" : "Bag compartment"}
      </span>
    </div>
  );
}
