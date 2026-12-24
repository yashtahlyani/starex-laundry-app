"use client";

import { useState, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence, useScroll, useMotionValueEvent } from "framer-motion";
import { Menu, X, ArrowRight, LogIn, LayoutDashboard, LogOut, Settings, ChevronLeft, Sparkles } from "lucide-react";
import { getSupabaseBrowser } from "@/lib/supabaseClient";
import { isOwnerUser } from "@/lib/owner";
import Logo from "@/components/Logo";
import { DRY_CLEAN_COMBO } from "@/lib/pricing";

// About and Contact live in the footer (shown identically on every page,
// mobile and desktop) rather than duplicated up here — keeps the header nav
// short.
//
// FAQ was in that group until 2026-11-21, when the owner asked for it in the
// menu itself, directly below How It Works. Fair: the two answer the same
// kind of question, and someone who has just read how the service works is
// the person most likely to want the FAQ next — which is the same reason the
// homepage FAQ block sits where it does.
// Lockers sits next to Services because it is a way of using the service, not
// a page about the company -- and because until 24 Dec 2026 the only route to
// it was a card two screens down the homepage, which is to say no route at
// all for anyone who did not scroll.
const links = [
  { href: "/services",     label: "Services" },
  { href: "/lockers",      label: "Lockers" },
  { href: "/pricing",      label: "Pricing" },
  { href: "/offer",        label: "Offer" },
  { href: "/how-it-works", label: "How It Works" },
  { href: "/faq",          label: "FAQ" },
];

export default function Navbar() {
  const pathname                  = usePathname();
  const router                    = useRouter();
  const isHome                    = pathname === "/";
  const [scrolled, setScrolled]   = useState(false);
  const [hidden, setHidden]       = useState(false);
  const [menuOpen, setMenuOpen]   = useState(false);
  const [acctOpen, setAcctOpen]   = useState(false);
  const [user, setUser]           = useState<any>(null);
  const [isOwner, setIsOwner]     = useState(false);
  const acctRef                   = useRef<HTMLDivElement>(null);
  const lastY                     = useRef(0);
  const { scrollY }               = useScroll();

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user);
      setIsOwner(isOwnerUser(user));
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      setIsOwner(isOwnerUser(session?.user));
    });
    return () => subscription.unsubscribe();
  }, []);

  useMotionValueEvent(scrollY, "change", (y) => {
    setScrolled(y > 40);
    if (y > lastY.current && y > 100) setHidden(true);
    else setHidden(false);
    lastY.current = y;
  });

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (acctRef.current && !acctRef.current.contains(e.target as Node)) setAcctOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [menuOpen]);

  async function handleSignOut() {
    await getSupabaseBrowser().auth.signOut();
    setUser(null);
    setIsOwner(false);
    window.location.href = "/";
  }

  const initials = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.charAt(0).toUpperCase()
    : (user?.email ?? "U").charAt(0).toUpperCase();

  const firstName = user?.user_metadata?.full_name?.split(" ")[0] ?? user?.email?.split("@")[0];

  return (
    <>
      <motion.header
        animate={{ y: hidden && !menuOpen ? -100 : 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 30 }}
        style={{
          position: "fixed", top: 0, left: 0, right: 0, zIndex: 500,
          height: scrolled ? "64px" : "72px",
          // Solid white (was rgba 0.96 + blur(10px)); the blur forced the
          // browser to re-composite the fixed header on every scroll frame,
          // which was the main cause of scroll jank. Opaque bg looks identical
          // over the white page and composites for free.
          background: "#FFFFFF",
          borderBottom: "1px solid rgba(20,20,20,0.07)",
          transition: "height 0.3s ease",
        }}
      >
        <div style={{ maxWidth: "1200px", margin: "0 auto", padding: "0 24px", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between" }}>

          {/* Logo */}
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <AnimatePresence>
              {!isHome && (
                <motion.button
                  initial={{ opacity: 0, x: -10, width: 0 }}
                  animate={{ opacity: 1, x: 0, width: 32 }}
                  exit={{ opacity: 0, x: -10, width: 0 }}
                  transition={{ type: "spring", stiffness: 300, damping: 28 }}
                  onClick={() => router.back()}
                  aria-label="Go back"
                  style={{
                    background: "rgba(20,20,20,0.06)", border: "none", borderRadius: 8,
                    cursor: "pointer", width: 32, height: 32, display: "flex",
                    alignItems: "center", justifyContent: "center",
                    color: "#4A4A4A", flexShrink: 0, overflow: "hidden",
                  }}
                >
                  <ChevronLeft size={16} />
                </motion.button>
              )}
            </AnimatePresence>
            <a href="/" style={{ textDecoration: "none", display: "flex", alignItems: "center" }}>
              <motion.div whileHover={{ scale: 1.04 }} transition={{ type: "spring", stiffness: 320, damping: 20 }} style={{ display: "flex", alignItems: "center" }}>
                <Logo color="#161616" fontSize="3rem" />
              </motion.div>
            </a>
            <span className="md:hidden" style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "1.1rem", letterSpacing: "-0.01em", color: "#161616" }}>
              Starex
            </span>
          </div>

          {/* Desktop nav */}
          <nav className="hidden md:flex" style={{ alignItems: "center", gap: "4px" }}>
            {links.map((link) =>
              link.href === "/offer" ? (
                <a key={link.href} href={link.href} style={{
                  display: "inline-flex", alignItems: "center", gap: 5, textDecoration: "none",
                  background: "linear-gradient(135deg,#F4524D,#ED1D24)", color: "#FFFFFF",
                  padding: "6px 13px", borderRadius: 999, marginRight: 2,
                  fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.82rem", whiteSpace: "nowrap",
                }}>
                  <Sparkles size={11} /> {link.label}
                </a>
              ) : (
                <a
                  key={link.href}
                  href={link.href}
                  style={{
                    textDecoration: "none",
                    fontFamily: "Kodchasan, sans-serif",
                    fontWeight: 500,
                    fontSize: "0.9rem",
                    padding: "6px 14px",
                    borderRadius: 8,
                    color: "#4A4A4A",
                    transition: "color 0.2s, background 0.2s",
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.color = "#ED1D24"; (e.currentTarget as HTMLElement).style.background = "rgba(184,50,79,0.06)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.color = "#4A4A4A"; (e.currentTarget as HTMLElement).style.background = "transparent"; }}
                >
                  {link.label}
                </a>
              )
            )}
          </nav>

          {/* Desktop right CTAs */}
          <div className="hidden md:flex" style={{ alignItems: "center", gap: 10 }}>
            {isOwner ? (
              <>
                <a href="/admin" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.875rem", padding: "8px 16px", color: "#B30F14", textDecoration: "none", border: "1px solid rgba(168,47,75,0.3)", borderRadius: 8 }}>
                  <Settings size={13} /> Console
                </a>
                <button onClick={handleSignOut} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.875rem", padding: "8px 12px", color: "#8C8C8C", background: "none", border: "none", cursor: "pointer" }}>
                  <LogOut size={13} />
                </button>
              </>
            ) : user ? (
              <div ref={acctRef} style={{ position: "relative" }}>
                <button onClick={() => setAcctOpen(o => !o)} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.875rem", padding: "6px 8px 6px 6px", color: "#161616", background: "rgba(20,20,20,0.05)", border: "1px solid rgba(20,20,20,0.1)", borderRadius: 999, cursor: "pointer" }}>
                  <span style={{ width: 26, height: 26, borderRadius: "50%", background: "linear-gradient(135deg,#F4524D,#ED1D24)", color: "#FFFFFF", display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.75rem" }}>
                    {initials}
                  </span>
                  {firstName}
                </button>
                <AnimatePresence>
                  {acctOpen && (
                    <motion.div initial={{ opacity: 0, y: 8, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.97 }} transition={{ duration: 0.15 }}
                      style={{ position: "absolute", top: "calc(100% + 10px)", right: 0, width: 210, background: "#ffffff", border: "1px solid rgba(20,20,20,0.08)", borderRadius: 14, padding: 6, boxShadow: "0 12px 40px rgba(0,0,0,0.12)" }}>
                      {[
                        { href: "/dashboard", icon: LayoutDashboard, label: "Dashboard" },
                        { href: "/account", icon: Settings, label: "Account settings" },
                      ].map(item => (
                        <a key={item.href} href={item.href} onClick={() => setAcctOpen(false)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 9, color: "#161616", textDecoration: "none", fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem" }}
                          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "rgba(20,20,20,0.05)"}
                          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = "transparent"}
                        >
                          <item.icon size={15} color="#ED1D24" /> {item.label}
                        </a>
                      ))}
                      <div style={{ height: 1, background: "rgba(20,20,20,0.08)", margin: "4px 0" }} />
                      <button onClick={() => { setAcctOpen(false); handleSignOut(); }} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 9, color: "#4A4A4A", background: "none", border: "none", cursor: "pointer", fontFamily: "Kodchasan, sans-serif", fontSize: "0.875rem" }}>
                        <LogOut size={15} /> Sign out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <a href="/auth" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.875rem", padding: "8px 16px", color: "#4A4A4A", textDecoration: "none", border: "1px solid rgba(20,20,20,0.12)", borderRadius: 8, transition: "color 0.2s" }}>
                <LogIn size={13} /> Sign In
              </a>
            )}
            {!isOwner && (
              <a href="/book" className="btn-primary" style={{ gap: 6, fontSize: "0.875rem", padding: "10px 20px" }}>
                Book Now <ArrowRight size={14} />
              </a>
            )}
          </div>

          {/* Hamburger */}
          <button className="md:hidden" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle menu"
            style={{ background: "none", border: "none", cursor: "pointer", color: "#161616", padding: "8px" }}>
            <AnimatePresence mode="wait">
              {menuOpen
                ? <motion.div key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.18 }}><X size={22} /></motion.div>
                : <motion.div key="m" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.18 }}><Menu size={22} /></motion.div>
              }
            </AnimatePresence>
          </button>
        </div>
      </motion.header>

      {/* Mobile full-screen menu */}
      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            style={{ position: "fixed", inset: 0, zIndex: 490, background: "#FFFFFF", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 40px" }}
          >
            <motion.a
              href="/offer" onClick={() => setMenuOpen(false)}
              initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ duration: 0.35 }}
              style={{
                display: "flex", alignItems: "center", gap: 8, textDecoration: "none",
                background: "linear-gradient(135deg,#F4524D,#ED1D24)", color: "#FFFFFF",
                padding: "12px 16px", borderRadius: 14, marginBottom: 24,
                fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.8125rem",
              }}
            >
              <Sparkles size={14} style={{ flexShrink: 0 }} />
              {DRY_CLEAN_COMBO.tagline} Dry Clean — {DRY_CLEAN_COMBO.title}
            </motion.a>
            <nav style={{ display: "flex", flexDirection: "column" }}>
              {links.map((link, i) => {
                const isOffer = link.href === "/offer";
                return (
                <motion.div
                  key={link.href}
                  initial={{ y: 30, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: 15, opacity: 0 }}
                  transition={{ delay: i * 0.05, duration: 0.4, ease: [0.25, 0.4, 0.25, 1] }}
                  style={{ borderBottom: i < links.length - 1 ? "1px solid rgba(20,20,20,0.08)" : "none" }}
                >
                  <a
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className="mobile-nav-link"
                    style={{
                      textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "space-between",
                      padding: "18px 4px", fontSize: "1.5rem", fontFamily: "Poppins, sans-serif", fontWeight: isOffer ? 700 : 600,
                      color: isOffer ? "#ED1D24" : "#161616", letterSpacing: "-0.02em", lineHeight: 1.2, borderRadius: 10,
                    }}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      {isOffer && <Sparkles size={18} color="#ED1D24" style={{ flexShrink: 0 }} />}
                      {link.label}
                    </span>
                    <ArrowRight size={20} color="#ED1D24" style={{ flexShrink: 0 }} />
                  </a>
                </motion.div>
                );
              })}
            </nav>
            <style>{`
              .mobile-nav-link { -webkit-tap-highlight-color: transparent; transition: background-color 0.12s ease; }
              .mobile-nav-link:active { background-color: rgba(184,50,79,0.08); }
            `}</style>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.35 }}
              style={{ marginTop: "40px", display: "flex", flexDirection: "column", gap: 12 }}>
              {user ? (
                <>
                  <a href="/book" className="btn-primary" style={{ justifyContent: "center" }} onClick={() => setMenuOpen(false)}>
                    Book Pickup <ArrowRight size={14} />
                  </a>
                  <a href="/dashboard" onClick={() => setMenuOpen(false)} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.9rem", padding: "12px 20px", color: "#4A4A4A", background: "none", textDecoration: "none", border: "1px solid rgba(20,20,20,0.15)", borderRadius: 12, cursor: "pointer" }}>
                    <LayoutDashboard size={14} /> Dashboard
                  </a>
                  <button onClick={() => { setMenuOpen(false); handleSignOut(); }} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.9rem", padding: "12px 20px", color: "#4A4A4A", background: "none", border: "1px solid rgba(20,20,20,0.15)", borderRadius: 12, cursor: "pointer" }}>
                    <LogOut size={14} /> Sign out
                  </button>
                </>
              ) : (
                <>
                  <a href="/book" className="btn-primary" style={{ justifyContent: "center" }} onClick={() => setMenuOpen(false)}>
                    Book Pickup <ArrowRight size={14} />
                  </a>
                  <a href="/auth" onClick={() => setMenuOpen(false)} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, fontFamily: "Kodchasan, sans-serif", fontWeight: 500, fontSize: "0.9rem", padding: "12px 20px", color: "#4A4A4A", background: "none", textDecoration: "none", border: "1px solid rgba(20,20,20,0.15)", borderRadius: 12 }}>
                    <LogIn size={14} /> Sign In
                  </a>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
