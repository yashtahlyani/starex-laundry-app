"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Lock, ArrowRight } from "lucide-react";

/**
 * The homepage entry into the locker journey — "the option would be there on
 * home page that schedule a locker drop off" (owner, 15 Dec 2026).
 *
 * WHY IT HIDES ITSELF
 *
 * It renders nothing at all until at least one locker site is live, with one
 * exception: a signed-in member of staff sees banks that are still being set
 * up, behind a "Staff preview" badge, so this card can be approved before a
 * customer meets it. The API decides that, not this component - an anonymous
 * visitor is served an empty list and nothing renders. The
 * homepage is the most valuable surface on the site and a prominent button
 * leading to an empty list is worse than no button: it reads as a broken
 * feature to a customer who was about to book something we can actually
 * deliver today. The moment a building is switched on in the database, the
 * entry appears by itself with no deploy.
 *
 * It is a client component for the same reason — app/page.tsx is a client
 * component, so it cannot await the site list. One fetch, and silence if the
 * answer is empty.
 */

type SiteSummary = {
  slug: string;
  building: string;
  city: string;
  free: number;
  total: number;
  /** "Open 24 hours", "7:00 am – 8:00 pm", or null when not recorded. */
  hours: string | null;
  /** null when the hours are unknown — then nothing is claimed either way. */
  openNow: boolean | null;
  /** This bank's own waive_minimum. Residential banks waive the $40 floor. */
  noMinimum?: boolean;
};

type ComingSoonSummary = { building: string; city: string; noMinimum?: boolean };

export default function LockerEntry() {
  const [sites, setSites] = useState<SiteSummary[] | null>(null);
  /**
   * Banks signed but not fitted. The owner asked for the locker option on the
   * homepage from day one and for the next few locations to read "coming
   * soon" -- so the card appears as soon as either exists, and changes what
   * it offers rather than appearing and disappearing.
   */
  const [comingSoon, setComingSoon] = useState<ComingSoonSummary[]>([]);
  // True only when the API served banks that are not live yet, which it does
  // only for a signed-in member of staff. An anonymous visitor gets an empty
  // list and this component renders nothing, exactly as before.
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/lockers")
      .then(r => (r.ok ? r.json() : { sites: [] }))
      .then(d => {
        if (!live) return;
        setSites(d.sites ?? []);
        setComingSoon(d.comingSoon ?? []);
        setPreview(!!d.preview);
      })
      .catch(() => { if (live) setSites([]); });
    return () => { live = false; };
  }, []);

  // Nothing to show, or not known yet. No skeleton: a placeholder that
  // usually resolves to nothing is just a layout shift with extra steps.
  if (!sites || (sites.length === 0 && comingSoon.length === 0)) return null;

  // No bookable bank yet, but buildings are signed. The card still appears --
  // the owner wants the programme visible from the homepage -- but it must
  // not read as a button that books something, because nothing here can be
  // booked. Different heading, different verb on the link, no door count.
  const teaser = sites.length === 0;

  const cities = Array.from(new Set(
    (teaser ? comingSoon : sites).map(s => s.city),
  ));
  const freeDoors = sites.reduce((n, s) => n + s.free, 0);
  // Any bank she could walk to right now. A card promising a drop-off
  // "whenever it suits you" above a list of banks that all shut at eight is
  // the mall problem on the most-read page on the site.
  const openSites = sites.filter(s => s.openNow !== false);

  /**
   * Whether this card may promise "no minimum order" without qualification.
   *
   * The homepage speaks for every bank at once, so the promise is only safe
   * when every bank it is speaking for keeps it. The owner has agreed to
   * waive the $40 floor in the residential lobbies; the mall and shop-front
   * hosts are still being negotiated (24 Dec 2026) and a bank there may well
   * keep the minimum. One such bank in the list and the blanket sentence
   * becomes false for the resident it happens to apply to.
   *
   * `!== false` so a bank from an API that predates the field is read as
   * waiving, which matches every bank live today. The honest middle ground is
   * "at most of our locations" -- not a retreat to silence, because the whole
   * reason the popup exists is that this is the strongest thing we can say.
   */
  const banksSpokenFor = teaser ? comingSoon : sites;
  const everyBankWaives = banksSpokenFor.every(s => s.noMinimum !== false);
  const someBankWaives = banksSpokenFor.some(s => s.noMinimum !== false);

  return (
    // Top padding, not bottom: it separates the card from the stats band
    // above, and the section below it on the homepage brings its own 72px.
    <section style={{ background: "#FFFFFF", padding: "72px 0 0" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 24px" }}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.5, ease: [0.25, 0.4, 0.25, 1] }}
          style={{
            border: "1px solid #ECECEC", borderRadius: 20, overflow: "hidden",
            display: "grid", gridTemplateColumns: "1fr", background: "#FAFAFA",
          }}
        >
          <div style={{ padding: "32px 28px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
              <span style={{
                width: 30, height: 30, borderRadius: 999, background: "var(--brand)",
                display: "grid", placeItems: "center", flexShrink: 0,
              }}>
                <Lock size={15} style={{ color: "#FFFFFF" }} aria-hidden />
              </span>
              <p style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.75rem",
                letterSpacing: "0.1em", textTransform: "uppercase",
                color: "var(--brand)", margin: 0,
              }}>
                {teaser ? "Coming soon \u00b7 Smart lockers" : "New \u00b7 Smart lockers"}
              </p>
              {preview && (
                <span style={{
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.625rem",
                  letterSpacing: "0.08em", textTransform: "uppercase",
                  background: "#161616", color: "#FFFFFF",
                  padding: "4px 9px", borderRadius: 999, whiteSpace: "nowrap",
                }}>
                  Staff preview
                </span>
              )}
            </div>

            <h2 style={{
              fontFamily: "Poppins, sans-serif", fontWeight: 700,
              fontSize: "clamp(1.5rem, 3.5vw, 2rem)", lineHeight: 1.2,
              margin: "0 0 12px", color: "#111",
            }}>
              {teaser ? "Smart lockers are on the way" : "Schedule a locker drop-off"}
            </h2>

            <p style={{
              fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", lineHeight: 1.7,
              color: "#555", margin: "0 0 22px", maxWidth: 560,
            }}>
              {teaser ? (
                <>
                  We&rsquo;re fitting Starex locker banks in lobbies and partner stores
                  across {cities.join(" & ")}. Drop your bag in whenever it suits you,
                  collect it clean from the same bank
                  {someBankWaives && <>, and{" "}
                    <strong style={{ color: "#111" }}>
                      no minimum order{everyBankWaives ? "" : " at most locations"}
                    </strong></>}.
                </>
              ) : (
                <>
                  There&rsquo;s a Starex locker bank in your lobby. Book in a minute, get a
                  door number and a code, and leave your bag whenever it suits you &mdash;
                  no waiting in for a driver
                  {someBankWaives && <>, and{" "}
                    <strong style={{ color: "#111" }}>
                      no minimum order{everyBankWaives ? "" : " at most locations"}
                    </strong></>}.
                </>
              )}
            </p>

            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <Link href="/lockers" style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                background: "var(--brand)", color: "#FFFFFF",
                padding: "14px 26px", borderRadius: 999, textDecoration: "none",
              }}>
                {teaser ? "See the locations" : "Find my locker"}
                <ArrowRight size={16} aria-hidden />
              </Link>

              {/* Concrete beats adjectives: a live door count is the thing that
                  makes this feel real, and it is the only number here nobody
                  has to take on trust. */}
              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem",
                color: "#777", margin: 0,
              }}>
                {teaser ? (
                  // "Being fitted" would overstate it while these are areas
                  // rather than signed buildings. The count is still the real
                  // number and still the concrete thing on the card.
                  <>
                    Coming soon to {comingSoon.length} area{comingSoon.length === 1 ? "" : "s"}
                    {" · "}
                    {cities.join(" & ")}
                  </>
                ) : (
                  <>
                    {/* Free doors at a bank that is shut is not availability.
                        Counting only the open ones is the difference between a
                        true number and a number that sends someone out at nine
                        o'clock to a locked lobby. */}
                    {openSites.reduce((n, s) => n + s.free, 0) > 0
                      ? <><strong style={{ color: "#2E7D32" }}>{openSites.reduce((n, s) => n + s.free, 0)} door{openSites.reduce((n, s) => n + s.free, 0) === 1 ? "" : "s"} free</strong> right now</>
                      : freeDoors > 0
                        ? <>Every bank is closed right now</>
                        : <>All doors in use right now</>}
                    {" · "}
                    {sites.length} location{sites.length === 1 ? "" : "s"} in {cities.join(" & ")}
                    {comingSoon.length > 0 && <> · {comingSoon.length} more coming</>}
                  </>
                )}
              </p>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
