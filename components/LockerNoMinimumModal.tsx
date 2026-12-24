"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { X, Check } from "lucide-react";
import { MINIMUM_ORDER } from "@/lib/pricing";

/**
 * "In locker there will be no minimum order needed — make the customer know
 * this by pop up" (owner, 24 Dec 2026).
 *
 * WHY A POPUP WHEN THE PAGE ALREADY SAYS IT
 *
 * It said it in six places and all six were a clause inside a sentence about
 * something else. The $40 floor is the single biggest reason a resident with
 * one shirt does not book -- she has seen the minimum on the pricing page and
 * she does not read the small print that lifts it. A line she skims cannot
 * undo a number she already believes.
 *
 * SHOWN ONCE PER SESSION, ACROSS BOTH PAGES
 *
 * One sessionStorage key shared by the building page and the booking form, so
 * someone who scans the QR, reads this, and then taps through to book is not
 * shown it twice. sessionStorage rather than localStorage on purpose: a
 * resident who comes back next week has forgotten, and this is good news
 * rather than a cookie notice -- the cost of showing it again is low and the
 * cost of her not knowing is an order we never get.
 *
 * It never blocks anything. Escape closes it, the backdrop closes it, and it
 * carries one button that does nothing but dismiss.
 */

const SEEN_KEY = "starex.locker.no-minimum.seen";

export default function LockerNoMinimumModal({
  building,
}: {
  /** Named so she can see it is her building, not a generic promotion. */
  building?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setMounted(true);
    let seen = false;
    try { seen = sessionStorage.getItem(SEEN_KEY) === "1"; } catch { /* private mode */ }
    if (seen) return;

    // A beat after paint. Appearing in the same frame as the page reads as a
    // glitch, and arriving while she is still reading the heading is worse
    // than arriving a moment later.
    const t = setTimeout(() => setOpen(true), 650);
    return () => clearTimeout(t);
  }, []);

  const dismiss = () => {
    setOpen(false);
    try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* private mode */ }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") dismiss(); };
    window.addEventListener("keydown", onKey);
    // Moving focus into the dialog is what makes Escape work for a keyboard
    // user and what tells a screen reader the dialog is now the thing.
    closeRef.current?.focus();
    // Behind a modal the page must not scroll under it.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.2 }}
          onClick={dismiss}
          style={{
            position: "fixed", inset: 0, zIndex: 1000,
            background: "rgba(16,16,16,0.46)",
            backdropFilter: "blur(2px)",
            display: "grid", placeItems: "center", padding: 20,
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="locker-no-min-title"
            onClick={e => e.stopPropagation()}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduceMotion ? 0 : 0.26, ease: [0.22, 0.61, 0.36, 1] }}
            style={{
              position: "relative",
              width: "100%", maxWidth: 420,
              background: "#FFFFFF", borderRadius: 20,
              boxShadow: "0 24px 60px rgba(0,0,0,0.24)",
              overflow: "hidden",
            }}
          >
            <button
              ref={closeRef}
              type="button"
              onClick={dismiss}
              aria-label="Close"
              style={{
                position: "absolute", top: 12, right: 12,
                width: 32, height: 32, borderRadius: 999,
                border: "none", background: "rgba(0,0,0,0.05)",
                display: "grid", placeItems: "center", cursor: "pointer", color: "#555",
              }}
            >
              <X size={15} aria-hidden />
            </button>

            {/* The number is the message, so it gets the space. Everything
                else on this card exists to explain it. */}
            <div style={{ padding: "38px 28px 12px", textAlign: "center" }}>
              <p style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.6875rem",
                letterSpacing: "0.14em", textTransform: "uppercase",
                color: "#ED1D24", margin: "0 0 14px",
              }}>
                Locker drop-off
              </p>

              <h2 id="locker-no-min-title" style={{
                fontFamily: "Poppins, sans-serif", fontWeight: 700,
                fontSize: "clamp(1.5rem, 6vw, 1.875rem)", lineHeight: 1.15,
                margin: "0 0 14px", color: "#111",
              }}>
                No minimum order
              </h2>

              <p style={{
                fontFamily: "Kodchasan, sans-serif", fontSize: "1rem", lineHeight: 1.7,
                color: "#555", margin: "0 0 6px",
              }}>
                Everywhere else on the site a pickup starts at{" "}
                <strong style={{ color: "#111" }}>${MINIMUM_ORDER.standardCad}</strong>.
                {building ? ` At ${building}` : " At a Starex locker"}, that doesn&rsquo;t apply
                &mdash; send one shirt if that&rsquo;s all you have, and pay for one shirt.
              </p>
            </div>

            <ul style={{
              listStyle: "none", margin: "8px 0 0", padding: "0 28px",
              display: "grid", gap: 10,
            }}>
              {[
                "Pay for exactly what you send, by weight or by item",
                "Pickup and delivery still included",
                "Drop off whenever the building is open",
              ].map(line => (
                <li key={line} style={{
                  display: "flex", alignItems: "flex-start", gap: 10,
                  fontFamily: "Kodchasan, sans-serif", fontSize: "0.9375rem",
                  lineHeight: 1.55, color: "#444",
                }}>
                  <span style={{
                    width: 18, height: 18, borderRadius: 999, background: "#F1F8F2",
                    display: "grid", placeItems: "center", flexShrink: 0, marginTop: 2,
                  }}>
                    <Check size={11} style={{ color: "#2E7D32" }} aria-hidden />
                  </span>
                  {line}
                </li>
              ))}
            </ul>

            <div style={{ padding: "22px 28px 28px" }}>
              <button
                type="button"
                onClick={dismiss}
                style={{
                  width: "100%",
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem",
                  background: "#ED1D24", color: "#FFFFFF",
                  border: "none", padding: "14px 24px", borderRadius: 999, cursor: "pointer",
                }}
              >
                Got it
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
