"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Lock } from "lucide-react";

/**
 * The pill that follows you down the page.
 *
 * ON THE HOMEPAGE IT OFFERS THE LOCKER, EVERYWHERE ELSE IT OFFERS A PICKUP.
 *
 * "In home page there are two navigations for pickup -- one is Schedule Free
 * Pickup and Book Pickup. Keep one Schedule Free Pickup for dry cleaning and
 * the below one (Book Pickup) write LOCKER DROP OFF. So on homepage both are
 * visible equally" (owner, 24 Dec 2026).
 *
 * The two said the same thing before this: Schedule Free Pickup in the hero
 * and Book Pickup in the pill both went to /book, so the second was a
 * duplicate of the first rather than a second option. Pointing it at the
 * lockers costs nothing and gives the homepage the two real choices.
 *
 * Scoped to the homepage deliberately. This pill is the booking button on
 * every other page -- /pricing, /services, the city pages -- and those are
 * read by someone deciding whether to book a pickup, not by someone looking
 * for a locker. Repointing it everywhere would take the booking CTA off the
 * pages where it earns the most, to answer a question about the homepage.
 */
export default function FloatingCTA() {
  const [visible, setVisible] = useState(false);
  const path = usePathname();
  const isHome = path === "/";

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 400);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.a
          href={isHome ? "/lockers" : "/book"}
          aria-label={isHome ? "Schedule a locker drop-off" : "Book a pickup"}
          initial={{ opacity: 0, y: 24, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.9 }}
          transition={{ type: "spring", stiffness: 340, damping: 26 }}
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.97 }}
          style={{
            position: "fixed",
            bottom: 28,
            right: 24,
            zIndex: 400,
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            background: "linear-gradient(180deg,#F4524D 0%,#ED1D24 100%)",
            color: "#FFFFFF",
            fontFamily: "Poppins, sans-serif",
            fontWeight: 600,
            fontSize: "0.9375rem",
            padding: "13px 24px",
            borderRadius: 120,
            textDecoration: "none",
            boxShadow: "0 8px 32px rgba(184,50,79,0.4), 0 2px 8px rgba(0,0,0,0.25)",
            whiteSpace: "nowrap",
          }}
        >
          {isHome
            ? <><Lock size={15} aria-hidden /> Locker Drop-Off <ArrowRight size={15} /></>
            : <>Book Pickup <ArrowRight size={15} /></>}
        </motion.a>
      )}
    </AnimatePresence>
  );
}
