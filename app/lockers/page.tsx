import Link from "next/link";
import { MapPin, Clock, PackageCheck, ArrowRight } from "lucide-react";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { LockerService } from "@/lib/services/locker.service";
import { getAdminUser } from "@/lib/adminAuth";
import type { SiteAvailability } from "@/lib/repositories/locker.repository";
import { SERVICE_AREA, PHONE, PHONE_HREF } from "@/lib/pricing";
import { describeLockerHours, isLockerOpenNow } from "@/lib/lockers";
import type { LockerSiteRow } from "@/lib/repositories/locker.repository";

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

type Loaded = {
  sites: SiteAvailability[];
  comingSoon: LockerSiteRow[];
  preview: boolean;
};

async function loadSites(): Promise<Loaded> {
  const empty: Loaded = { sites: [], comingSoon: [], preview: false };
  try {
    const service = new LockerService(getSupabaseAdmin());

    // Announced banks are public and independent of whether anything is live
    // yet, so they are fetched either way. Wrapped on its own because the
    // `announce` column arrives in a later migration than the rest of this
    // page, and a missing column must not empty the live directory.
    let comingSoon: LockerSiteRow[] = [];
    try { comingSoon = await service.listAnnounced(); } catch { /* not migrated */ }

    const live = await service.listAvailability();
    if (live.length) return { sites: live, comingSoon, preview: false };

    // Nothing live yet. Staff get to see the banks being set up, so the
    // thing can be checked before a customer ever meets it.
    const admin = await getAdminUser();
    if (!admin) return { ...empty, comingSoon };
    const all = await service.listAvailability({ includeInactive: true });
    // An announced bank is already listed below as coming soon; showing it a
    // second time in the staff preview as though it were bookable would make
    // the preview a worse guide to what customers see, not a better one.
    const announcedIds = new Set(comingSoon.map(c => c.id));
    const drafts = all.filter(a => !announcedIds.has(a.site.id));
    return { sites: drafts, comingSoon, preview: drafts.length > 0 };
  } catch {
    // Migration not applied yet. An empty directory is the honest answer.
    return empty;
  }
}

export default async function LockersPage() {
  const { sites, comingSoon, preview } = await loadSites();
  const byCity = sites.reduce<Record<string, SiteAvailability[]>>((acc, s) => {
    (acc[s.site.city] ??= []).push(s);
    return acc;
  }, {});

  /**
   * Whether the directory may make the no-minimum promise for all of them.
   *
   * waive_minimum is per bank. The residential lobbies waive the $40 floor;
   * whether the mall and shop-front hosts will is still open (24 Dec 2026).
   * A heading that speaks for every bank on the page can only promise what
   * every bank on the page honours, so one bank keeping the minimum softens
   * the sentence to "at most locations" rather than making it a lie. Each
   * building's own card states its own position exactly, further down.
   */
  const listed = [...sites.map(s => s.site), ...comingSoon];
  const everyBankWaives = listed.length > 0 && listed.every(s => s.waive_minimum !== false);
  const someBankWaives = listed.some(s => s.waive_minimum !== false);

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
            and collect it from the same bank when it comes back clean.
            {someBankWaives && (
              <>
                <strong style={{ color: "#111" }}>
                  {" "}No minimum order{everyBankWaives ? "" : " at most locations"}
                </strong>
                {everyBankWaives ? " — even one shirt is fine." : " — even one shirt is fine. Each building says which below."}
              </>
            )}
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
              // Not "the same code opens the same door". The door returns to
              // the pool as soon as the driver empties it -- that is what lets
              // six doors serve a whole building -- so the return leg gets a
              // fresh code and whichever door is free. Section 13 of the Terms
              // has always said this; the marketing copy did not.
              { Icon: Clock, title: "Collect it clean", desc: "We message you a new code when it's back. It may be a different door, so check the message." },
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
          {sites.length === 0 && comingSoon.length === 0 ? (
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
                        <Hours site={site} />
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

          {/* No bank is bookable yet, but areas are announced -- so the branch
              above rendered an empty grid and the only thing after it was a
              phone number. Somebody who has just pressed "Schedule a Locker
              Drop-Off" in the hero arrives exactly here, and a dead end is a
              lost order: she came ready to book.

              This is NOT the empty state further up, which only fires when
              there is nothing at all. It says plainly that no door is open
              yet, and gives her the two things she can actually do today. */}
          {sites.length === 0 && comingSoon.length > 0 && (
            <div style={{
              border: "1px solid #ECECEC", borderRadius: 16, padding: "32px 28px",
              textAlign: "center", background: "#FAFAFA", marginBottom: 36,
            }}>
              <h2 style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.25rem",
                margin: "0 0 10px", color: "#111",
              }}>
                No locker bank is open yet
              </h2>
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", lineHeight: 1.7,
                color: "#666", margin: "0 auto 20px", maxWidth: 520,
              }}>
                The first banks are being fitted now, in the areas below. Until yours
                is live we&rsquo;ll still collect from your door &mdash; free pickup and
                delivery across {SERVICE_AREA}, same cleaning, same prices.
              </p>
              <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/book" style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                  background: "var(--brand)", color: "#FFFFFF", padding: "12px 24px",
                  borderRadius: 999, textDecoration: "none",
                }}>
                  Book a free doorstep pickup
                </Link>
                <Link href="/contact" style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                  border: "1.5px solid #DDD", color: "#111", padding: "12px 24px",
                  borderRadius: 999, textDecoration: "none",
                }}>
                  Ask for a locker in my building
                </Link>
              </div>
            </div>
          )}

          {comingSoon.length > 0 && <ComingSoon sites={comingSoon} />}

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
 * When the bank can actually be reached.
 *
 * The owner's first concrete example on 24 Dec 2026 was a mall that locks its
 * doors at 8pm, and that one fact decides whether this feature helps someone
 * or wastes their evening. A resident who drives over at nine because the
 * page implied a 24-hour service, and finds the shutter down with her laundry
 * still in the boot, has had the worst experience this product can produce.
 *
 * Renders NOTHING when the hours are unknown. A blank is honest; a guess, or
 * a default of "24 hours", is the exact failure above.
 */
function Hours({ site }: { site: LockerSiteRow }) {
  const label = describeLockerHours(site);
  if (!label) return null;
  const open = isLockerOpenNow(site);

  return (
    <p style={{
      display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap",
      fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem",
      color: "#777", margin: "6px 0 0",
    }}>
      <Clock size={13} style={{ color: "#999", flexShrink: 0 }} aria-hidden />
      {label}
      {/* Only shown when we actually know. `open` is null for a bank with no
          hours recorded, and silence beats a confident wrong answer. */}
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
}

/**
 * Banks that are signed but not fitted yet.
 *
 * Owner, 24 Dec 2026: "for now the 1st will be live then 5-6 locations and
 * there coming soon." Worth the space because the commonest reaction to this
 * page is "not my building" — and a list that shows the programme is growing
 * turns that from a dead end into a reason to check back, or to ask.
 *
 * Deliberately NOT links and deliberately without door counts: there are no
 * doors yet, and a card that looks bookable and is not is worse than no card.
 * Nothing here is invented either — every row is one the owner has entered,
 * so an empty list renders nothing rather than filling the gap with places
 * that have not agreed to host a bank.
 */
function ComingSoon({ sites }: { sites: LockerSiteRow[] }) {
  return (
    <div style={{ marginTop: 8 }}>
      <h2 style={{
        fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.125rem",
        margin: "0 0 6px", color: "#111",
      }}>
        Coming soon
      </h2>
      <p style={{
        fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
        color: "#666", margin: "0 0 16px",
      }}>
        These are the areas we&rsquo;re putting locker banks in next. Each one
        appears here, with its address and its opening hours, the day it&rsquo;s
        ready to use.
      </p>
      <div style={{ display: "grid", gap: 10 }}>
        {sites.map(site => {
          const hours = describeLockerHours(site);
          return (
            <div key={site.id} style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              gap: 16, flexWrap: "wrap",
              border: "1px dashed #DCDCDC", borderRadius: 14,
              padding: "18px 22px", background: "#FAFAFA",
            }}>
              <div style={{ minWidth: 220, flex: 1 }}>
                <p style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700,
                  fontSize: "1rem", margin: "0 0 4px", color: "#444",
                }}>{site.building}</p>
                <p style={{
                  fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem",
                  color: "#888", margin: 0,
                }}>
                  {site.city}{hours ? ` · ${hours}` : ""}
                </p>
              </div>
              <span style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.75rem",
                padding: "6px 14px", borderRadius: 999, whiteSpace: "nowrap",
                background: "#F0F0F0", color: "#666",
              }}>
                {site.expected_live_on
                  ? new Date(`${site.expected_live_on}T12:00:00`).toLocaleDateString("en-CA", {
                      month: "long", year: "numeric", timeZone: "America/Toronto",
                    })
                  : "Coming soon"}
              </span>
            </div>
          );
        })}
      </div>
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
