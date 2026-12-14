"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Search, ArrowRight } from "lucide-react";
import { VISIBLE_FAQ_CATEGORIES as categories, faqJsonLd } from "@/lib/faq";

const ease = [0.25, 0.4, 0.25, 1] as const;


function AccordionItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderBottom: "1px solid #E5E7EB", overflow: "hidden" }}>
      <button
        onClick={() => setOpen(!open)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", padding: "20px 0", background: "none", border: "none", cursor: "pointer", textAlign: "left", gap: 16 }}
      >
        <span style={{ fontFamily: "Poppins, sans-serif", fontWeight: 500, fontSize: "1rem", color: "#161616", letterSpacing: "-0.01em" }}>{q}</span>
        <motion.div animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.25 }} style={{ flexShrink: 0 }}>
          <ChevronDown size={18} color="#6B6B6B" />
        </motion.div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease }}
          >
            <p style={{ paddingBottom: 20, color: "#6B6B6B", fontSize: "0.9375rem", lineHeight: 1.75, fontFamily: "Kodchasan, sans-serif" }}>{a}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function FAQ() {
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState(categories[0].name);

  const filtered = search.trim()
    ? categories.flatMap(c => c.faqs.filter(f => f.q.toLowerCase().includes(search.toLowerCase()) || f.a.toLowerCase().includes(search.toLowerCase())))
    : (categories.find(c => c.name === activeCategory)?.faqs ?? []);

  return (
    <div style={{ background: "#FFFFFF" }}>
      {/* Structured data for every question on the page. This page had none,
          which is a gap on the one page most likely to earn a rich result.
          Built from the rendered categories, so it can never advertise a
          question the page does not actually answer. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqJsonLd(categories.flatMap(c => c.faqs))),
        }}
      />

      {/* Hero */}
      <section style={{
        paddingTop: 120, paddingBottom: 72, position: "relative", overflow: "hidden",
        backgroundColor: "var(--brand)",
        backgroundImage: "url(/images/starex/08_towels_vase_without_copy.jpg)",
        backgroundSize: "cover", backgroundPosition: "68% center", backgroundRepeat: "no-repeat", minHeight: 540,
      }}>
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "rgba(184,50,79,0.55)" }} />
        <div style={{ maxWidth: 720, margin: "0 auto", padding: "0 24px", textAlign: "center", position: "relative" }}>
          <motion.span className="eyebrow" style={{ color: "rgba(255,255,255,0.8)" }} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>FAQ</motion.span>
          <motion.h1
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.65, delay: 0.08, ease }}
            style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(2.5rem,5vw,3.75rem)", letterSpacing: "-0.022em", lineHeight: 1.1, color: "#ffffff", marginBottom: 20 }}
          >
            Got <em style={{ fontStyle: "italic" }}>questions?</em>
          </motion.h1>
          <motion.p
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.5, delay: 0.22 }}
            style={{ color: "rgba(255,255,255,0.85)", fontSize: "1.0625rem", marginBottom: 32, fontFamily: "Kodchasan, sans-serif" }}
          >
            Everything you need to know about Starex. Can&apos;t find an answer? We&apos;re just a message away.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.3 }}
            style={{ position: "relative", maxWidth: 480, margin: "0 auto" }}
          >
            <Search size={18} style={{ position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)", color: "rgba(255,255,255,0.4)" }} />
            <input
              type="text"
              placeholder="Search questions…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                width: "100%", padding: "14px 14px 14px 48px", borderRadius: 12,
                background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)",
                color: "#ffffff", fontSize: "0.9375rem", fontFamily: "Kodchasan, sans-serif",
                outline: "none", boxSizing: "border-box",
              }}
            />
          </motion.div>
        </div>
      </section>

      {/* Content */}
      <section style={{ padding: "80px 0 96px" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 24px", display: "grid", gridTemplateColumns: "220px 1fr", gap: 48 }} className="faq-layout">
          {!search && (
            <nav>
              <p style={{ fontFamily: "Kodchasan, sans-serif", fontWeight: 700, fontSize: "0.75rem", color: "#9CA3AF", textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>Categories</p>
              {categories.map(c => (
                <button
                  key={c.name}
                  onClick={() => setActiveCategory(c.name)}
                  style={{
                    display: "block", width: "100%", textAlign: "left", padding: "10px 14px", borderRadius: 10,
                    background: activeCategory === c.name ? "rgba(184,50,79,0.1)" : "none",
                    border: "none", cursor: "pointer", marginBottom: 4,
                    color: activeCategory === c.name ? "#B30F14" : "#6B6B6B",
                    fontFamily: "Poppins, sans-serif", fontWeight: activeCategory === c.name ? 600 : 400,
                    fontSize: "0.9rem",
                  }}
                >
                  {c.name}
                  <span style={{ float: "right", fontSize: "0.75rem", color: "#9CA3AF" }}>
                    {c.faqs.length}
                  </span>
                </button>
              ))}
            </nav>
          )}

          <div style={search ? { gridColumn: "1 / -1" } : {}}>
            {search && (
              <p style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.9rem", color: "#6B6B6B", marginBottom: 24 }}>
                {filtered.length} result{filtered.length !== 1 ? "s" : ""} for &quot;{search}&quot;
              </p>
            )}
            <div style={{ background: "#ffffff", borderRadius: 20, padding: "8px 32px", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
              {filtered.length === 0 ? (
                <div style={{ padding: "48px 0", textAlign: "center" }}>
                  <p style={{ color: "#6B6B6B", fontFamily: "Kodchasan, sans-serif" }}>No results found. Try a different search term.</p>
                  <a href="/contact" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 16, color: "#B30F14", fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.9rem", textDecoration: "none" }}>
                    Contact us <ArrowRight size={14} />
                  </a>
                </div>
              ) : (
                filtered.map((f, i) => <AccordionItem key={i} q={f.q} a={f.a} />)
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Still need help */}
      <section style={{ padding: "64px 0 96px", textAlign: "center" }}>
        <div style={{ maxWidth: 480, margin: "0 auto", padding: "0 24px" }}>
          <h2 style={{ fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "clamp(1.5rem,3vw,2rem)", color: "#161616", marginBottom: 12, letterSpacing: "-0.022em" }}>
            Still need <em className="display-accent" style={{ display: "inline" }}>help?</em>
          </h2>
          <p style={{ color: "#6B6B6B", marginBottom: 28, fontFamily: "Kodchasan, sans-serif" }}>Our team responds within 1 business hour, 7 days a week.</p>
          <a href="/contact" className="btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "13px 28px" }}>
            Contact Us <ArrowRight size={15} />
          </a>
        </div>
      </section>

      <style>{`
        @media (max-width: 768px) {
          .faq-layout { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
