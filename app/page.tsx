"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, CheckCircle, Shield, Leaf, Clock, X, XCircle, Lock } from "lucide-react";
import { HST_LABEL, DRY_CLEAN_COMBO, PHONE, PHONE_HREF } from "@/lib/pricing";
import { BUSINESS_JSON_LD } from "@/lib/schema";
import TrustBadge from "@/components/TrustBadge";
import ReviewsSection from "@/components/ReviewsSection";
import HomeFaq, { homeFaqJsonLd } from "@/components/HomeFaq";
import LockerEntry from "@/components/LockerEntry";

const ease = [0.25, 0.4, 0.25, 1] as const;

/** Height of the fixed navbar at rest (it shrinks to 64px once scrolled).
 *  Keep in step with components/Navbar.tsx. */
const NAV_H = 72;

/** Brand image folder, so the srcSet lists below stay readable. */
const B = "/images/starex";

const marqueeItems = [
  "Fully Insured", "$40 Minimum Order", "24–48h Turnaround", "$2 Per Pound",
  // "Same-Day Service Available" unqualified reads as same-day dry cleaning,
  // which isn't offered — express covers Wash & Fold and, when the day's
  // capacity allows, dry cleaning. Both subject to availability.
  "Same-Day Wash & Fold", "Dry Cleaning & Ironing", "Car & Sofa Detailing", "No Hidden Fees",
];

const cities = ["Brampton", "Mississauga"];

const comparisons = [
  { feature: "Getting There",     them: "Drive yourself",              us: "Free pickup & delivery" },
  { feature: "Time Required",     them: "1–2 hours waiting",           us: "60-second booking" },
  { feature: "Garment Sorting",   them: "You sort everything",         us: "We sort by colour & fabric" },
  { feature: "Cleaning Products", them: "Generic detergents",          us: "Premium, skin-safe products" },
  { feature: "Order Tracking",    them: "No updates — just wait",      us: "Real-time status updates" },
  { feature: "Pricing",           them: "Coin-by-coin, adds up",       us: "$2/lb or $100/mo flat" },
];

function AnimatedContent({ children, style, delay = 0 }: { children: React.ReactNode; style?: React.CSSProperties; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.6, delay, ease }}
      style={style}
    >
      {children}
    </motion.div>
  );
}

// Static, not animated counters. These used to count up from zero, which meant
// the server-rendered page — the thing a visitor sees before JavaScript runs,
// and the only thing Google indexes — read "$0 Per Pound", "$0 Minimum Order",
// "0%" and "0hr". A paid visitor landing on $0 prices at the exact moment they
// are deciding whether to trust the business is as bad as it gets, and it was
// live while the Facebook ad was running (107 landing-page views, 0 bookings).
//
// Every value here is also one that can actually be checked. The old "98%
// On-Time Delivery" was not a measured number, so it's been replaced with the
// combo, which is both true and the thing the business most wants booked.
const stats: { value: string; label: string; desc: string }[] = [
  { value: "$2",       label: "Per Pound",       desc: "Wash & Fold, no surprises" },
  { value: "$40",      label: "Minimum Order",   desc: "Flat, before HST" },
  { value: "24–48h",   label: "Turnaround",      desc: "Standard, door to door" },
  { value: "5 for $50", label: "Dry Clean Combo", desc: "Any 5 pieces, blanket included" },
];

const pasteColors = ["#EDEDED", "#F2F2F2", "#EAEAEA", "#E5E5E5", "#EDEDED", "#F2F2F2"];

const services = [
  { num: "01", title: "Wash & Fold",           desc: "Professional wash, dry and fold for everyday laundry. Sorted by colour, dried right, crisp.",        price: "$2/lb",        tags: ["Everyday", "Delivery Included"] },
  { num: "02", title: "Dry Cleaning",          desc: "Expert care for suits, sarees, gowns and delicates — even leather jackets and wedding dresses.",       price: "From $4.99",      tags: ["Delicates", "Delivery Included"] },
  { num: "03", title: "Wash & Press",         desc: "Everything washed and pressed, priced by weight — no counting garments. Back crisp and ready to wear.", price: "$5/lb",           tags: ["New", "Delivery Included"] },
  { num: "04", title: "Same Day Dry Cleaning", desc: "Need your garments back today? 50% extra on the normal dry cleaning price. Please confirm slot availability before booking.", price: "50% extra",        tags: ["Same-day", "Delivery Included"] },
  { num: "05", title: DRY_CLEAN_COMBO.tagline, desc: `${DRY_CLEAN_COMBO.description} ${DRY_CLEAN_COMBO.exclusions}`,                                          price: `$${DRY_CLEAN_COMBO.priceCad} flat`, tags: [DRY_CLEAN_COMBO.title, "Delivery Included"], href: "/offer" },
  { num: "06", title: "Ironing & Press",       desc: "Crisp, boardroom-ready garments every single time. From baby clothes to complex pleated dresses.",     price: "From $1.99",      tags: ["Shirts", "Delivery Included"] },
  { num: "07", title: "Household & Bedding",   desc: "Duvets, blankets, curtains, rugs and more — fluffed, bagged and brought back fresh.",                  price: "From $9.99",      tags: ["Duvets", "Delivery Included"] },
  { num: "08", title: "Car & Sofa Detailing",  desc: "Interior detailing, deep clean and shampoo for vehicles and sofas. Final pricing upon inspection.",    price: "From $200",       tags: ["New", "Detailing"] },
];

const steps = [
  { label: "Step 1", title: "Schedule Pickup",  desc: "Book online in 60 seconds. Choose your date, time window and service type. We remember your preferences.", tags: ["60-Second Booking", "Any Day"] },
  { label: "Step 2", title: "We Collect",        desc: "Contactless pickup at your door — no need to be home. Sealed, labelled and logged the moment it leaves your hands.", tags: ["Contactless", "GPS Tracked"] },
  // "within 24 hours" contradicted the 24–48h promise used everywhere else on
  // the site. One promise, stated the same way in every place a customer reads it.
  { label: "Step 3", title: "Fresh Delivery",    desc: "Clean, folded and returned in 24–48 hours — or ironed and hung. Ready to wear, zero stress.", tags: ["24–48h Return", "Insured"] },
];

const trust = [
  { Icon: Shield, title: "Fully Insured",  desc: "Your garments are insured — see our claim policy in the Terms & Conditions." },
  { Icon: Leaf,   title: "Eco-Friendly",   desc: "Biodegradable detergents. Low-water wash cycles." },
  { Icon: CheckCircle, title: "No Hidden Fees", desc: "Every price confirmed with you before we start." },
  // Was "98% of deliveries arrive within the promised window" — a measured-
  // sounding number nobody has measured. Replaced with what's actually true
  // and provable: you pick the window, and you're told before we start.
  { Icon: Clock,  title: "You Pick The Window", desc: "Choose your pickup window when you book. We confirm before we collect." },
];

export default function Home() {
  const [promoDismissed, setPromoDismissed] = useState(false);

  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(BUSINESS_JSON_LD) }} />
      {/* Generated from the same array the section renders, so the markup can
          never describe answers the page doesn't show. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(homeFaqJsonLd) }} />

      {/* The navbar is position:fixed and nothing in the layout reserves its
          height -- every page compensates for itself (the hero below used to
          do it with paddingTop:80). The offer strip sits above that, at the
          very top of <main>, so it got no compensation at all: it was
          position:absolute, reserved no height, and painted over the hero.
          At 390px it wraps to three lines and covered 19px of the heading
          above the H1.

          This wrapper reserves the navbar once and the strip is in normal
          flow inside it, so it pushes the hero down instead of sitting on
          top of it however far its text wraps. NAV_H must track the
          navbar's unscrolled height in components/Navbar.tsx.

          A dated Black Friday notice used to sit here too, above the strip.
          It and lib/promo.ts were removed when the week ended (2026-11-29).
          If another dated notice is ever added, it goes inside this wrapper
          for the same reason. */}
      <div style={{ paddingTop: NAV_H }}>
        {/* Offer strip */}
        <AnimatePresence>
          {!promoDismissed && (
            <motion.div
              initial={{ y: -20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              // The 1.2s delay is for the entrance -- the strip slides in after
              // the hero has settled. Without its own transition the exit
              // inherits that delay too, so dismissing it did nothing for over
              // a second. That was survivable while the strip floated above
              // the page; now that it is in flow and its removal moves the
              // hero, a dead click is not.
              exit={{ opacity: 0, transition: { delay: 0, duration: 0.2 } }}
              transition={{ delay: 1.2, duration: 0.4, ease }}
              className="promo-strip"
              style={{
                background: "var(--brand)",
                display: "flex", alignItems: "center", justifyContent: "center",
                // The locker copy is roughly twice the length of the combo line
                // it replaced, so the row has to be allowed to break rather
                // than squeeze the sentence into a column beside the button.
                flexWrap: "wrap",
                padding: "10px 24px", gap: 16,
              }}
            >
              {/* This bar has carried three things. First the $40 minimum —
                  the most valuable strip on the site spent stating a barrier to
                  entry. Then the 5-for-$50 combo, after two customers in Sept
                  2026 found us through Google, never saw it, and paid more for
                  less. Now the locker-siting pitch, per the client on 25 Dec
                  2026: "put this banner on top ... delete that old banner
                  (offer is going on just give that space to locker location
                  ad)".

                  THE COMBO IS NOT WITHDRAWN. It keeps the /offer page, the nav
                  pill, the hero subheading, the pricing table and the booking
                  summary — it loses this strip and nothing else. Anyone reading
                  this later: do not "restore" the offer here on the assumption
                  it was dropped by accident.

                  The audience is also different from the rest of the page.
                  Every other word on this site is written for someone with
                  laundry; this sentence is for a building owner or property
                  manager. That is why it ends in a phone number instead of a
                  booking link — siting a locker bank is a conversation, not a
                  checkout — and why it does not point at /lockers, which is
                  written for residents of a building that already has one. */}
              <p style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem", color: "#FFFFFF", margin: 0, textAlign: "center" }}>
                <Lock size={14} aria-hidden style={{ display: "inline", verticalAlign: "-2px", marginRight: 6 }} />
                <strong style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700 }}>Have a location?</strong>{" "}
                {/* Two lengths of the same sentence, swapped by CSS at 600px.
                    The full one is the client's wording exactly. On a 390px
                    phone it ran to three lines and the strip stood 137px tall
                    — a sixth of the screen before the hero even started — so
                    the short one drops "in your building" and "free for
                    residents" and holds two lines. What it keeps is the part
                    a building owner is reading for: the income and the fact
                    that it is no work for them.

                    Both are in the HTML and one is display:none. That is the
                    point: no JavaScript, no width measurement, nothing that
                    can flash the wrong copy before it corrects itself. */}
                <span className="promo-full">Install a Starex laundry locker in your building — earn extra income, zero work, free for residents.</span>
                <span className="promo-short">Install a Starex laundry locker — earn extra income, zero work.</span>
              </p>
              <a href={PHONE_HREF} style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.8125rem",
                color: "var(--brand)", background: "#FFFFFF",
                padding: "4px 14px", borderRadius: 999, textDecoration: "none", whiteSpace: "nowrap",
              }}>
                Call {PHONE}
              </a>
              <button
                onClick={() => setPromoDismissed(true)}
                aria-label="Dismiss"
                style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,0.7)", display: "flex", padding: 4, marginLeft: 4 }}
              >
                <X size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ══ HERO — flat white/cream editorial, red used as bold accent only ══ */}
      <section style={{
        // Was 100vh with paddingTop:80 to clear the navbar. The wrapper above
        // reserves that now, so the hero asks for the rest of the screen
        // rather than a full one underneath it.
        minHeight: `calc(100vh - ${NAV_H}px)`, display: "flex", alignItems: "center",
        position: "relative", overflow: "hidden",
        background: "#FFFFFF",
      }}>


        <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "90px 24px 60px", position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 56, alignItems: "center" }} className="hero-grid">

          {/* Left — bold editorial copy */}
          <div>
            <motion.div initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, ease }}
              style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 28 }}>
              <div className="rule-mark" aria-hidden="true"><span /><span /><span /></div>
              <span style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.75rem", letterSpacing: "0.14em", textTransform: "uppercase", color: "#161616" }}>
                Canada&apos;s Premium Laundry Service
              </span>
            </motion.div>

            {/* H1 set by the owner on 26 Nov 2026 for the Brampton and
                Mississauga search terms. It is 74 characters against the old
                "Fresh laundry, delivered to your door." -- which is why the
                type is smaller here than it was: at the previous 4.75rem cap
                the city line alone ran about 1030px inside a 548px column and
                broke out of the hero. Sized so the longest line fits the
                column on desktop and a 360px phone without wrapping oddly.
                Measured, not guessed: at 2.5rem the city line came to exactly
                548px inside a 548px column and broke after "Brampton &". */}
            <h1 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "clamp(1.5rem,3.2vw,2.25rem)", letterSpacing: "-0.025em", lineHeight: 1.1, color: "#161616", marginBottom: "28px" }}>
              {["Dry cleaning & laundry,", "picked up and delivered"].map((line, i) => (
                <motion.span key={i} initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.1 + i * 0.1, ease }} style={{ display: "block" }}>
                  {line}
                </motion.span>
              ))}
              <motion.span initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.3, ease }}
                style={{ display: "block", color: "var(--brand)" }}>
                in Brampton &amp; Mississauga.
              </motion.span>
            </h1>

            <motion.p initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.45, ease }}
              style={{ color: "#6B6B6B", fontSize: "1.0625rem", lineHeight: 1.75, maxWidth: "42ch", marginBottom: 40, fontFamily: "Kodchasan, sans-serif" }}>
              Schedule a pickup in 60 seconds. We wash, fold, and deliver — you relax.
              Wash &amp; Fold just $2/lb — or dry clean 5 pieces for $50 flat.
            </motion.p>

            {/* The offer, above the fold and clickable. It previously appeared
                only as a banner far down the page and a nav pill, and customers
                arriving from Google were booking single items at full price
                without ever seeing it (per client, 2026-09-29). The duvet
                comparison is the exact case that lost money: $39.99 for one
                duvet versus $50 for that duvet plus 4 garments. */}
            <motion.a
              href="/offer"
              initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.5, ease }}
              whileHover={{ y: -2 }}
              style={{
                display: "flex", alignItems: "center", gap: 14, textDecoration: "none",
                background: "#FFF5F6", border: "1.5px solid rgba(184,50,79,0.25)",
                borderLeft: "5px solid var(--brand)", borderRadius: 14,
                padding: "14px 18px", marginBottom: 32, maxWidth: "44ch",
              }}
            >
              <div>
                <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.0625rem", color: "#161616", margin: 0, lineHeight: 1.3 }}>
                  Dry clean 5 pieces for $50
                  <span style={{ color: "var(--brand)" }}> — blanket included</span>
                </p>
                <p style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", color: "#6B6B6B", margin: "4px 0 0", lineHeight: 1.5 }}>
                  One king duvet on its own is $39.99. Add 4 garments for $10 more.
                </p>
              </div>
              <ArrowRight size={18} color="#B30F14" style={{ flexShrink: 0, marginLeft: "auto" }} />
            </motion.a>

            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.55, ease }}
              style={{ display: "flex", gap: "14px", flexWrap: "wrap" }}>
              <a href="/book" className="btn-primary" style={{ fontSize: "1rem", padding: "14px 34px" }}>
                Schedule Free Pickup <ArrowRight size={16} />
              </a>
              {/* The second way in, not a footnote to the first.
                  "In homepage, like Schedule a Pickup, like that in
                  appropriate design -- Schedule a Locker Drop-Off" (owner,
                  24 Dec 2026).

                  Deliberately NOT the same red fill as Schedule Free Pickup:
                  two identical primaries make a visitor choose before she
                  knows the difference, and doorstep pickup is still the
                  journey most people want. Red border and red text put it at
                  the same level of importance without competing for the same
                  click.

                  Rendered unconditionally, unlike the card further down the
                  page. That card hides itself because an empty list under a
                  prominent button reads as a broken feature -- but /lockers
                  now always has something on it, and a button that appears
                  only after a fetch would shift the hero under the reader's
                  cursor.

                  Labelled "Locker Drop-Off", not "Schedule a Locker
                  Drop-Off". The hero's text column is 548px and the longer
                  label needs 569px beside the primary, so it wrapped and left
                  Schedule Free Pickup alone on its own line. Sitting the two
                  side by side is the point of the request -- the parallel is
                  carried by the weight and position, which is what reads as
                  "like Schedule a Pickup", not by repeating the verb. */}
              <a href="/lockers" style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                color: "var(--brand)", padding: "13px 28px", borderRadius: 120,
                border: "1.5px solid var(--brand)", textDecoration: "none",
                background: "#FFFFFF",
              }}>
                <Lock size={15} aria-hidden /> Locker Drop-Off
              </a>
              <a href="/how-it-works" style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.9375rem",
                color: "#161616", padding: "13px 28px", borderRadius: 120,
                border: "1.5px solid rgba(20,20,20,0.16)", textDecoration: "none",
              }}>
                See How It Works
              </a>
              {/* Hidden until there are enough real ratings to mean anything. */}
              <TrustBadge compact />
            </motion.div>

            {/* Trust strip — factual claims only (insured, service area, turnaround).
                No star ratings or customer counts here: those aren't backed by
                real, verifiable numbers yet, and displaying them risks a Google
                manual action for misleading content/reviews. Swap in real
                Google Business Profile stats once they exist. */}
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6, delay: 0.75, ease }}
              style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "48px", flexWrap: "wrap" }}>
              {["Fully insured", "Delivery Included", "Brampton & Mississauga", "24–48h turnaround"].map(item => (
                <span key={item} style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#F2F2F2", borderRadius: 999, padding: "6px 14px", fontSize: "0.8rem", fontFamily: "Kodchasan, sans-serif", fontWeight: 600, color: "#4A4A4A" }}>
                  <CheckCircle size={12} color="#B30F14" /> {item}
                </span>
              ))}
            </motion.div>
          </div>

          {/* Right — official Starex brand imagery, shown at its own aspect ratio so nothing gets cropped */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.7, delay: 0.2, ease }}
            className="hero-panel"
            style={{
              position: "relative", borderRadius: 28, overflow: "hidden",
              aspectRatio: "1717 / 916", width: "100%",
              boxShadow: "0 24px 60px rgba(20,20,20,0.12)",
            }}
          >
            {/* Same treatment as the offer banner: this was 441 KB of JPEG
                shown in a column about 548 px wide. It is not the phone cost
                the owner asked about -- .hero-panel is display:none below
                900px, so phones skip it -- but it is the largest thing a
                desktop visitor waits for, so it is the LCP element. */}
            <picture>
              <source
                type="image/webp"
                srcSet={`${B}/01_homepage_without_copy_v1-560.webp 560w, ${B}/01_homepage_without_copy_v1-1120.webp 1120w`}
                sizes="(max-width: 1248px) calc((100vw - 104px) / 2), 548px"
              />
              <img
                src={`${B}/01_homepage_without_copy_v1-fallback.jpg`}
                alt="Freshly folded laundry and a Starex pickup bag on an entryway bench, ready at the door"
                fetchPriority="high"
                decoding="async"
                width={1120}
                height={598}
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
            </picture>
          </motion.div>
        </div>
      </section>

      {/* ══ MARQUEE — flat brand red strip ══ */}
      <div style={{ background: "var(--brand)", padding: "14px 0", overflow: "hidden" }}>
        <div style={{ display: "flex", animation: "marquee 28s linear infinite", whiteSpace: "nowrap", width: "max-content", willChange: "transform" }}>
          {[...marqueeItems, ...marqueeItems].map((item, i) => (
            <span key={i} style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", fontWeight: 600, color: "rgba(255,255,255,0.8)", padding: "0 32px", letterSpacing: "0.08em", textTransform: "uppercase" }}>
              {item}
              <span style={{ marginLeft: 32, color: "#FFFFFF" }}>·</span>
            </span>
          ))}
        </div>
      </div>

      {/* ══ STATS — flat brand red band. Left photo-free on purpose: every
          photo on the site is used exactly once, and this band sits directly
          under the hero photo, so a plain band keeps the counters legible. ══ */}
      <section style={{
        padding: "64px 0", position: "relative",
        backgroundColor: "var(--brand)",
      }}>
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "rgba(184,50,79,0.55)" }} />
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px", position: "relative" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "16px" }} className="stats-grid">
            {stats.map((s, i) => (
              <AnimatedContent key={s.label} delay={i * 0.08}>
                <motion.div
                  className="card-stat"
                  whileHover={{ y: -4, boxShadow: "0 12px 40px rgba(0,0,0,0.15)" }}
                  transition={{ type: "spring", stiffness: 300, damping: 22 }}
                >
                  <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "clamp(2rem,3.5vw,2.8rem)", letterSpacing: "-0.02em", color: "#ffffff", lineHeight: 1, marginBottom: "8px" }}>
                    {s.value}
                  </p>
                  <p style={{ color: "#ffffff", fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.9375rem", marginBottom: "4px" }}>{s.label}</p>
                  <p style={{ color: "rgba(255,255,255,0.75)", fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem" }}>{s.desc}</p>
                </motion.div>
              </AnimatedContent>
            ))}
          </div>
        </div>
      </section>

      {/* ══ CITY COVERAGE ══ */}
      <div style={{ background: "var(--brand-dark)", padding: "24px 0" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.7rem", letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.7)", whiteSpace: "nowrap", flexShrink: 0 }}>
              Service Area
            </span>
            <div style={{ width: 1, height: 20, background: "rgba(255,255,255,0.1)", flexShrink: 0 }} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {cities.map((city, i) => (
                <motion.span
                  key={city}
                  initial={{ opacity: 0, y: 8 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: i * 0.04, ease }}
                  style={{
                    fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", fontWeight: 500,
                    color: "rgba(255,255,255,0.55)", background: "rgba(255,255,255,0.05)",
                    border: "1px solid rgba(255,255,255,0.09)", borderRadius: 999,
                    padding: "4px 14px", whiteSpace: "nowrap",
                  }}
                >
                  🍁 {city}
                </motion.span>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ══ LOCKERS — brings its own <section>, and renders NOTHING until a
          building is live, so the homepage is byte-identical today. Do not
          wrap it in a padded section: an empty wrapper would leave a band of
          dead space on a page where nothing is live yet. ══ */}
      <LockerEntry />

      {/* ══ OFFER BANNER — the 5-for-$50 creative shown whole. Its copy is baked
          into the image, so it's only ever shown uncropped like this, never as
          a background under live text. ══ */}
      <section style={{ padding: "72px 0 0", background: "#FFFFFF" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <AnimatedContent>
            <motion.a
              href="/offer"
              aria-label="See the 5 for $50 dry cleaning offer"
              whileHover={{ y: -4, boxShadow: "0 24px 60px rgba(20,20,20,0.16)" }}
              transition={{ type: "spring", stiffness: 300, damping: 24 }}
              style={{ display: "block", position: "relative", borderRadius: 24, overflow: "hidden", aspectRatio: "16 / 9", boxShadow: "0 12px 40px rgba(20,20,20,0.10)" }}
            >
              {/* Was a single 1920x1080 JPEG, 570 KB, displayed at most 1052
                  CSS px wide and far less than that on a phone -- the owner
                  spotted it on 26 Nov 2026. WebP at the widths actually
                  needed. Measured on a 390px phone: 76 KB at 3x pixel
                  density, 45 KB at 2x, against 570 KB before -- the browser
                  picks by CSS width times DPR, so a high-density screen
                  still takes the 1536w file and that is correct.
                  The JPEG is kept as the <img> fallback for anything that
                  cannot read WebP; browsers that can never request it. */}
              <picture>
                <source
                  type="image/webp"
                  srcSet={`${B}/10_offer_red_with_copy-640.webp 640w, ${B}/10_offer_red_with_copy-1024.webp 1024w, ${B}/10_offer_red_with_copy-1536.webp 1536w`}
                  sizes="(max-width: 1148px) calc(100vw - 48px), 1052px"
                />
                <img
                  src={`${B}/10_offer_red_with_copy-fallback.jpg`}
                  alt="Dry cleaning 5 for $50 plus HST — look sharp, spend less. Free pickup and delivery."
                  loading="lazy"
                  decoding="async"
                  width={1536}
                  height={864}
                  style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                />
              </picture>
            </motion.a>
          </AnimatedContent>
        </div>
      </section>

      {/* ══ HOW IT WORKS — light bg, vertical timeline ══ */}
      {/* Smaller top padding: sits right under the offer banner, which already separates the sections */}
      <section style={{ padding: "48px 0 96px", background: "#FFFFFF" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <AnimatedContent style={{ marginBottom: "72px" }}>
            <span className="eyebrow" style={{ color: "#431E2C" }}>How It Works</span>
            <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(1.875rem,4vw,2.75rem)", letterSpacing: "-0.022em", color: "#161616", maxWidth: "18ch" }}>
              Three steps to{" "}
              <span className="display-accent" style={{ fontWeight: 600 }}>clean.</span>
            </h2>
          </AnimatedContent>

          <div style={{ position: "relative", paddingLeft: "48px" }}>
            <div style={{ position: "absolute", left: "9px", top: "16px", bottom: "16px", width: "2px", background: "rgba(20,20,20,0.1)", borderRadius: 2 }} />
            {steps.map((step, i) => (
              <AnimatedContent key={step.label} delay={i * 0.1}>
                <div style={{ position: "relative", marginBottom: i < steps.length - 1 ? "64px" : 0 }}>
                  <div style={{ position: "absolute", left: "-43px", top: "6px", width: 16, height: 16, borderRadius: "50%", background: "#ED1D24", flexShrink: 0, boxShadow: "0 0 0 3px #FFFFFF, 0 0 0 5px rgba(184,50,79,0.22)" }} />
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
                    <span className="step-pill">{step.label}</span>
                  </div>
                  <h3 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "1.375rem", letterSpacing: "-0.015em", color: "#161616", marginBottom: "10px" }}>{step.title}</h3>
                  <p style={{ color: "#6B6B6B", fontSize: "1rem", lineHeight: 1.75, maxWidth: "55ch", marginBottom: "16px", fontFamily: "Kodchasan, sans-serif" }}>{step.desc}</p>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {step.tags.map(tag => <span key={tag} className="tag-outline-dark">{tag}</span>)}
                  </div>
                </div>
              </AnimatedContent>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ sits directly after How It Works, at the client's request
          (2026-11-19): someone who has just read how the service works is
          exactly the person with the next question. */}

      {/* ══ SERVICES — white, pastel cards ══ */}
      <section style={{ padding: "96px 0", background: "#ffffff" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <AnimatedContent style={{ marginBottom: "56px" }}>
            <span className="eyebrow" style={{ color: "#431E2C" }}>What We Offer</span>
            <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(1.875rem,4vw,2.75rem)", letterSpacing: "-0.022em", color: "#161616" }}>
              Services built for{" "}
              <span className="display-accent" style={{ fontWeight: 600 }}>your life.</span>
            </h2>
          </AnimatedContent>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: "16px" }} className="services-grid">
            {services.map((s, i) => {
              const Card = s.href ? motion.a : motion.div;
              return (
              <Card
                key={s.title}
                {...(s.href ? { href: s.href } : {})}
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.6, delay: i * 0.06, ease }}
                whileHover={{ y: -6, boxShadow: "0 20px 60px rgba(20,20,20,0.12)" }}
                style={{ background: pasteColors[i % pasteColors.length], borderRadius: "20px", padding: "32px 28px", height: "100%", display: "flex", flexDirection: "column", cursor: s.href ? "pointer" : "default", textDecoration: "none" }}
              >
                <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "2rem", letterSpacing: "-0.03em", color: "rgba(20,20,20,0.18)", lineHeight: 1, marginBottom: "28px" }}>{s.num}</p>
                <div style={{ height: "1px", background: "rgba(20,20,20,0.1)", marginBottom: "20px" }} />
                <h3 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "1.125rem", letterSpacing: "-0.01em", color: "#161616", marginBottom: "10px" }}>{s.title}</h3>
                <p style={{ color: "rgba(20,20,20,0.65)", fontSize: "0.9rem", lineHeight: 1.7, fontFamily: "Kodchasan, sans-serif", flexGrow: 1, marginBottom: "20px" }}>{s.desc}</p>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                  <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.9375rem", color: "#431E2C" }}>{s.price}</p>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {s.tags.map(tag => (
                    <span key={tag} style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.7rem", color: "#431E2C", background: "rgba(67,30,44,0.08)", borderRadius: 999, padding: "3px 9px" }}>
                      {tag}
                    </span>
                  ))}
                </div>
              </Card>
              );
            })}
          </div>

          <AnimatedContent style={{ textAlign: "center", marginTop: "48px" }}>
            <p style={{ color: "#8C8C8C", fontSize: "0.8125rem", marginBottom: 20, fontFamily: "Kodchasan, sans-serif" }}>
              Prices shown {HST_LABEL}.
            </p>
            <a href="/services" className="btn-ghost">
              View all services <ArrowRight size={14} />
            </a>
          </AnimatedContent>
        </div>
      </section>

      {/* ══ WHY STAREX — comparison ══ */}
      <section style={{ padding: "96px 0", background: "#FFFFFF" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: "80px", alignItems: "center" }} className="comparison-layout">

            {/* Left col */}
            <AnimatedContent>
              <span className="eyebrow" style={{ color: "#431E2C" }}>The Difference</span>
              <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(1.875rem,4vw,2.75rem)", letterSpacing: "-0.022em", color: "#161616", marginBottom: "16px" }}>
                Why Starex beats the{" "}
                <span className="display-accent" style={{ fontWeight: 600 }}>laundromat.</span>
              </h2>
              <p style={{ color: "#6B6B6B", fontSize: "1rem", lineHeight: 1.75, fontFamily: "Kodchasan, sans-serif", maxWidth: "38ch", marginBottom: "28px" }}>
                Skip the trip. Skip the wait. We handle everything, every time.
              </p>
              <a href="/book" className="btn-primary" style={{ display: "inline-flex" }}>
                Try it free <ArrowRight size={14} />
              </a>
            </AnimatedContent>

            {/* Right col — comparison table */}
            <AnimatedContent delay={0.15}>
              <div style={{ background: "#ffffff", borderRadius: 20, overflow: "hidden", border: "1px solid rgba(20,20,20,0.06)" }}>
                {/* Header row */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", padding: "16px 24px", background: "rgba(20,20,20,0.03)", borderBottom: "1px solid rgba(20,20,20,0.06)" }} className="comparison-row">
                  <span />
                  <span style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.75rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "rgba(20,20,20,0.35)", textAlign: "center" }}>Traditional</span>
                  <span style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.75rem", letterSpacing: "0.08em", textTransform: "uppercase", color: "#ED1D24", textAlign: "center" }}>Starex</span>
                </div>
                {comparisons.map((row, i) => (
                  <div key={row.feature} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", padding: "14px 24px", borderBottom: i < comparisons.length - 1 ? "1px solid rgba(20,20,20,0.06)" : "none", alignItems: "center", gap: 8 }} className="comparison-row">
                    <span style={{ fontFamily: "Poppins, sans-serif", fontWeight: 500, fontSize: "0.8125rem", color: "#161616" }}>{row.feature}</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }} className="comparison-cell">
                      <XCircle size={13} color="rgba(20,20,20,0.3)" strokeWidth={2} />
                      <span style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8rem", color: "rgba(20,20,20,0.45)", textAlign: "center" }}>{row.them}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }} className="comparison-cell">
                      <CheckCircle size={13} color="#ED1D24" strokeWidth={2.5} />
                      <span style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8rem", color: "#161616", fontWeight: 600, textAlign: "center" }}>{row.us}</span>
                    </div>
                  </div>
                ))}
              </div>
            </AnimatedContent>

          </div>
        </div>
      </section>

      {/* ══ REVIEWS — real customer words, straight from Google ══
            Sits after the comparison and before pricing: the customer has
            just been told why we're better, and this is someone other than
            us saying it, right before they see what it costs. Renders
            nothing until there are genuine reviews to show. */}
      <ReviewsSection />

      {/* ══ PRICING — cream ══ */}
      <section style={{ background: "#F2F2F2", padding: "96px 0" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <AnimatedContent style={{ textAlign: "center", marginBottom: "56px" }}>
            <span className="eyebrow" style={{ color: "#B30F14" }}>Simple Pricing</span>
            <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(1.875rem,4vw,2.75rem)", letterSpacing: "-0.022em", color: "#161616", marginBottom: "12px" }}>
              Pricing that{" "}
              <span className="display-accent" style={{ fontWeight: 600 }}>works for you.</span>
            </h2>
            <p style={{ color: "#6B6B6B", fontSize: "1.0625rem", maxWidth: "50ch", margin: "0 auto", fontFamily: "Kodchasan, sans-serif" }}>
              Pay per pound, or save with the monthly plan. No hidden fees, ever.
            </p>
          </AnimatedContent>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: "16px", maxWidth: 820, margin: "0 auto" }} className="pricing-preview-grid">
            {[
              { name: "Pay-Per-Pound", price: "$2", period: "/lb", desc: "No commitment, pay as you go",       features: ["$40 minimum order value", "24–48h turnaround", "Same-day Express at $3/lb"],                        popular: false },
              { name: "Monthly Plan",  price: "$100",  period: "/mo", desc: "Best value for regulars & business", features: ["2+1 pickups/month (up to 50 lbs)", "Free softener, hot wash & bleach", "Commercial discounts included"],  popular: true  },
            ].map((plan, i) => (
              <AnimatedContent key={plan.name} delay={i * 0.08}>
                <div style={{
                  background: "#ffffff",
                  border: plan.popular ? "none" : "1px solid rgba(20,20,20,0.08)",
                  borderRadius: "20px", padding: "32px",
                  transform: plan.popular ? "scale(1.03)" : "scale(1)",
                  position: "relative",
                  boxShadow: plan.popular ? "0 24px 64px rgba(0,0,0,0.14)" : "none",
                }}>
                  {plan.popular && (
                    <div style={{ position: "absolute", top: 20, right: 20, background: "var(--brand)", color: "#FFFFFF", fontSize: "0.7rem", fontWeight: 700, padding: "4px 12px", borderRadius: 999, letterSpacing: "0.06em", textTransform: "uppercase", fontFamily: "Kodchasan, sans-serif" }}>
                      Popular
                    </div>
                  )}
                  <p style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 600, fontSize: "0.8rem", letterSpacing: "0.1em", textTransform: "uppercase", color: "#8C8C8C", marginBottom: "10px" }}>{plan.name}</p>
                  <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "2.75rem", letterSpacing: "-0.03em", color: "#161616", lineHeight: 1 }}>
                    {plan.price}<span style={{ fontSize: "1rem", fontWeight: 400 }}>{plan.period}</span>
                  </p>
                  <p style={{ color: "#6B6B6B", fontSize: "0.875rem", margin: "8px 0 24px", fontFamily: "Kodchasan, sans-serif" }}>{plan.desc}</p>
                  <ul style={{ listStyle: "none", marginBottom: "28px", display: "flex", flexDirection: "column", gap: "10px" }}>
                    {plan.features.map(f => (
                      <li key={f} style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                        <CheckCircle size={15} color="#ED1D24" strokeWidth={2.5} />
                        <span style={{ color: "#4A4A4A", fontSize: "0.9rem", fontFamily: "Kodchasan, sans-serif" }}>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <a href="/pricing" className={plan.popular ? "btn-primary" : undefined} style={plan.popular ? { display: "block", textAlign: "center", textDecoration: "none" } : {
                    display: "block", textAlign: "center", padding: "12px", borderRadius: "120px",
                    background: "transparent",
                    border: "1.5px solid rgba(20,20,20,0.16)",
                    color: "#161616",
                    fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.875rem",
                    textDecoration: "none", transition: "all 0.2s ease",
                  }}>
                    {plan.popular ? "Get the plan" : "Book a pickup"}
                  </a>
                </div>
              </AnimatedContent>
            ))}
          </div>
        </div>
      </section>

      {/* ══ TRUST BADGES — cream ══ */}
      <section style={{ background: "#FFFFFF", padding: "64px 0" }}>
        <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "0 24px" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: "32px" }} className="trust-grid">
            {trust.map((t, i) => (
              <AnimatedContent key={t.title} delay={i * 0.07}>
                <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ width: 44, height: 44, borderRadius: "50%", background: "rgba(184,50,79,0.1)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
                    <t.Icon size={20} color="#ED1D24" />
                  </div>
                  <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "1rem", color: "#161616", marginBottom: "8px" }}>{t.title}</p>
                  <p style={{ color: "#6B6B6B", fontSize: "0.875rem", lineHeight: 1.65, fontFamily: "Kodchasan, sans-serif" }}>{t.desc}</p>
                </div>
              </AnimatedContent>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ — the last thing read before the booking button. Six questions
          only (the owner's pick, 2026-11-21): the remaining objections get
          answered at the moment someone decides, rather than sending them
          off to /faq and losing them. All fourteen are still on /faq, linked
          from the bottom of this block. */}
      <HomeFaq />

      {/* ══ CTA — flat brand red, bold & graphic ══ */}
      <section style={{
        padding: "120px 0", position: "relative", overflow: "hidden",
        background: "var(--brand)",
      }}>
        <div aria-hidden="true" style={{ position: "absolute", bottom: "-30px", left: "50%", transform: "translateX(-50%)", fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "160px", color: "rgba(255,255,255,0.08)", letterSpacing: "-8px", whiteSpace: "nowrap", lineHeight: 1, pointerEvents: "none", userSelect: "none" }}>
          Starex
        </div>
        <AnimatedContent style={{ maxWidth: 580, margin: "0 auto", textAlign: "center", padding: "0 24px", position: "relative" }}>
          <span style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.75rem", fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: "rgba(255,255,255,0.75)", display: "block", marginBottom: 14 }}>
            Get Started Today
          </span>
          <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "clamp(1.875rem,4vw,2.75rem)", letterSpacing: "-0.022em", color: "#ffffff", marginBottom: "16px" }}>
            Ready for fresh clothes?
          </h2>
          <p style={{ color: "rgba(255,255,255,0.75)", fontSize: "1.0625rem", marginBottom: "40px", fontFamily: "Kodchasan, sans-serif" }}>
            Book your first pickup today. $40 minimum order value.
          </p>
          <a href="/book" style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1rem",
            color: "var(--brand)", background: "#FFFFFF", padding: "15px 36px",
            borderRadius: 120, textDecoration: "none",
          }}>
            Schedule Free Pickup <ArrowRight size={16} />
          </a>
        </AnimatedContent>
      </section>

      <style>{`
        /* The long form of the locker strip is the default; the short one is
           revealed below. Keep this pair in step with the two spans above. */
        .promo-short { display: none; }
        @media (max-width: 600px) {
          .promo-full  { display: none !important; }
          .promo-short { display: inline !important; }
          /* Tighter too: at this width the Call button always takes its own
             row, so the default 16px gap and 10px padding read as dead space. */
          .promo-strip { gap: 10px !important; padding: 9px 16px !important; }
        }
        @media (max-width: 900px) {
          .hero-grid   { grid-template-columns: 1fr !important; }
          .hero-panel  { display: none !important; }
        }
        @media (max-width: 768px) {
          .stats-grid           { grid-template-columns: repeat(2,1fr) !important; }
          .services-grid        { grid-template-columns: 1fr !important; }
          .pricing-preview-grid { grid-template-columns: 1fr !important; }
          .trust-grid           { grid-template-columns: repeat(2,1fr) !important; }
          .comparison-layout    { grid-template-columns: 1fr !important; gap: 40px !important; }
        }
        @media (max-width: 480px) {
          .stats-grid { grid-template-columns: repeat(2,1fr) !important; }
          .trust-grid { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 420px) {
          .comparison-row  { padding-left: 14px !important; padding-right: 14px !important; gap: 4px !important; }
          .comparison-cell { flex-direction: column !important; gap: 2px !important; }
        }
      `}</style>
    </div>
  );
}
