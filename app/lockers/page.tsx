import Link from "next/link";
import { MapPin, Clock, PackageCheck, ArrowRight } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { getAdminUser } from "@/lib/adminAuth";
import type { SiteAvailability } from "@/lib/repositories/locker.repository";
import { SERVICE_AREA, PHONE, PHONE_HREF } from "@/lib/pricing";

/**
 * The public locker directory — "location wise where our locker is available",
 * which is what the owner asked for first.
 *
 * Server-rendered and force-dynamic. Dynamic because door availability is the
 * whole point and a cached count is a lie; server-rendered because this is
 * also the SEO asset nobody in this market has built — a page that answers
 * "laundry locker in my building" for every building we are in.
 */
export const dynamic = "force-dynamic";

const NAV_H = 72;

async function loadSites(): Promise<{ sites: SiteAvailability[]; preview: boolean }> {
  try {
    const service = new LockerService(getSupabaseAdmin());
    const live = await service.listAvailability();
    if (live.length) return { sites: live, preview: false };

    // Nothing live yet. Staff get to see the banks being set up, so the
    // thing can be checked before a customer ever meets it.
    const admin = await getAdminUser();
    if (!admin) return { sites: [], preview: false };
    const all = await service.listAvailability({ includeInactive: true });
    return { sites: all, preview: all.length > 0 };
  } catch {
    // Migration not applied yet. An empty directory is the honest answer.
    return { sites: [], preview: false };
  }
}

export default async function LockersPage() {
  const { sites, preview } = await loadSites();
  const byCity = sites.reduce<Record<string, SiteAvailability[]>>((acc, s) => {
    (acc[s.site.city] ??= []).push(s);
    return acc;
  }, {});

  return (
    <div style={{ paddingTop: NAV_H, background: "#FFFFFF", minHeight: "70vh" }}>
      {/* Staff-only. A customer with no live bank sees the empty directory,
          exactly as before - loadSites() returns nothing for them. */}
      {preview && (
        <div style={{
          background: "#161616", color: "#ffffff", padding: "10px 24px",
          fontFamily: "Poppins, sans-serif", fontSize: "0.8125rem", fontWeight: 600,
          textAlign: "center", letterSpacing: "-0.01em",
        }}>
          Preview - these banks are not live. Customers see an empty page.
        </div>
      )}
      <section style={{ padding: "64px 0 32px" }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px" }}>
          <p style={{
            fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.75rem",
            letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--brand)", margin: "0 0 12px",
          }}>
            Smart lockers
          </p>
          <h1 style={{
            fontFamily: "Poppins, sans-serif", fontWeight: 700,
            fontSize: "clamp(2rem, 5vw, 3rem)", lineHeight: 1.1, margin: "0 0 20px", color: "#111",
          }}>
            Drop off whenever<br />it suits you
          </h1>
          <p style={{
            fontFamily: "Kodchasan, sans-serif", fontSize: "1.0625rem", lineHeight: 1.7,
            color: "#555", maxWidth: 620, margin: "0 0 8px",
          }}>
            No waiting in for a driver. Leave your bag in the locker bank in your lobby,
            and collect it from the same door when it comes back clean.
            <strong style={{ color: "#111" }}> No minimum order</strong> — even one shirt is fine.
          </p>
        </div>
      </section>

      {/* How it works — three steps, because the mechanism is genuinely new to
          people and the single most common question will be "how do I open it". */}
      <section style={{ padding: "16px 0 48px" }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px" }}>
          <div style={{
            display: "grid", gap: 16,
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
          }}>
            {[
              { Icon: MapPin, title: "Book in a minute", desc: "Pick your building below and tell us what's in the bag. You get a door number and a code straight away." },
              { Icon: PackageCheck, title: "Leave your bag", desc: "The door is already open. Put the bag in, shut it, and type your code to lock it." },
              { Icon: Clock, title: "Collect it clean", desc: "We message you when it's back. The same code opens the same door." },
            ].map(({ Icon, title, desc }, i) => (
              <div key={title} style={{
                border: "1px solid #ECECEC", borderRadius: 14, padding: "22px 20px", background: "#FFFFFF",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                  <span style={{
                    width: 26, height: 26, borderRadius: 999, background: "var(--brand)",
                    color: "#fff", display: "grid", placeItems: "center",
                    fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.75rem",
                  }}>{i + 1}</span>
                  <Icon size={17} style={{ color: "var(--brand)" }} aria-hidden />
                </div>
                <h2 style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1rem",
                  margin: "0 0 6px", color: "#111",
                }}>{title}</h2>
                <p style={{
                  fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
                  lineHeight: 1.65, color: "#666", margin: 0,
                }}>{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── The directory itself ─────────────────────────────────────────── */}
      <section style={{ padding: "0 0 96px" }}>
        <div style={{ maxWidth: 960, margin: "0 auto", padding: "0 24px" }}>
          {sites.length === 0 ? (
            /* Not an error state. The first bank is being fitted, and a page
               that says so plainly is far better than one that 404s — this URL
               is going on signage and in the building deck. */
            <div style={{
              border: "1px solid #ECECEC", borderRadius: 16, padding: "40px 28px",
              textAlign: "center", background: "#FAFAFA",
            }}>
              <h2 style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.25rem",
                margin: "0 0 10px", color: "#111",
              }}>
                The first locker banks are going in now
              </h2>
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", lineHeight: 1.7,
                color: "#666", margin: "0 auto 20px", maxWidth: 480,
              }}>
                We&rsquo;re fitting smart lockers in apartment lobbies and partner stores
                across {SERVICE_AREA}. If you manage a building and want one,
                or you just want to know when yours is live, get in touch.
              </p>
              <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/contact" style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                  background: "var(--brand)", color: "#FFFFFF", padding: "12px 24px",
                  borderRadius: 999, textDecoration: "none",
                }}>
                  Ask about my building
                </Link>
                <Link href="/book" style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                  border: "1.5px solid #DDD", color: "#111", padding: "12px 24px",
                  borderRadius: 999, textDecoration: "none",
                }}>
                  Book a doorstep pickup
                </Link>
              </div>
            </div>
          ) : (
            Object.entries(byCity).map(([city, citySites]) => (
              <div key={city} style={{ marginBottom: 40 }}>
                <h2 style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.125rem",
                  margin: "0 0 16px", color: "#111",
                }}>{city}</h2>
                <div style={{ display: "grid", gap: 12 }}>
                  {citySites.map(({ site, free, total }) => (
                    <Link
                      key={site.slug}
                      href={`/lockers/${site.slug}`}
                      style={{
                        display: "flex", alignItems: "center", justifyContent: "space-between",
                        gap: 16, flexWrap: "wrap",
                        border: "1px solid #ECECEC", borderRadius: 14,
                        padding: "20px 22px", textDecoration: "none", background: "#FFFFFF",
                      }}
                    >
                      <div style={{ minWidth: 220, flex: 1 }}>
                        <p style={{
                          fontFamily: "Poppins, sans-serif", fontWeight: 700,
                          fontSize: "1.0625rem", margin: "0 0 4px", color: "#111",
                        }}>{site.building}</p>
                        <p style={{
                          fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem",
                          color: "#777", margin: 0,
                        }}>
                          {site.address}
                          {site.access_note ? ` · ${site.access_note}` : ""}
                        </p>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                        <DoorCount free={free} total={total} />
                        <ArrowRight size={18} style={{ color: "var(--brand)" }} aria-hidden />
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))
          )}

          <p style={{
            fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem", color: "#888",
            margin: "32px 0 0", textAlign: "center",
          }}>
            Not sure which door is yours, or a code that won&rsquo;t work?{" "}
            <a href={PHONE_HREF} style={{ color: "var(--brand)", fontWeight: 600 }}>{PHONE}</a>
          </p>
        </div>
      </section>
    </div>
  );
}

/**
 * Availability as words first, number second.
 *
 * "3 of 6 doors free" is what a resident needs; the bare number invites the
 * question it is meant to answer. Full banks say so in red rather than
 * showing "0", because zero reads as a loading state.
 */
function DoorCount({ free, total }: { free: number; total: number }) {
  const full = free === 0;
  return (
    <span style={{
      fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.8125rem",
      padding: "6px 14px", borderRadius: 999, whiteSpace: "nowrap",
      background: full ? "#FFF1F1" : "#F1F8F2",
      color: full ? "#C0392B" : "#2E7D32",
    }}>
      {full ? "All doors in use" : `${free} of ${total} doors free`}
    </span>
  );
}
