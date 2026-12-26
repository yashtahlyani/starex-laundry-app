import type { Metadata } from "next";
import "./globals.css";
import { BUSINESS_NAME } from "@/lib/pricing";
import PageLoader from "@/components/PageLoader";
import ScrollProgress from "@/components/ScrollProgress";
import LayoutShell from "@/components/LayoutShell";
import Analytics from "@/components/Analytics";

import { SITE_ORIGIN } from "@/lib/site";

const PROD_URL = SITE_ORIGIN;

export const metadata: Metadata = {
  metadataBase: new URL(PROD_URL),
  title: {
    // Owner's wording, 26 Nov 2026. Includes the brand itself, so it is set
    // as `default` (which bypasses the `%s | Starex` template) rather than
    // having " | Starex" appended twice. 57 characters, inside the ~60 Google
    // shows before truncating. Only the homepage uses this -- every other
    // page sets its own title.
    default: "Dry Cleaning & Laundry in Brampton & Mississauga | Starex",
    template: `%s | ${BUSINESS_NAME}`,
  },
  // Leads with the combo rather than the $40 minimum: the minimum is a barrier,
  // the combo is the reason to click, and it's what the business actually wants
  // people booking (per client, 2026-09-29).
  description: "Dry clean 5 pieces for $50 flat — blanket or quilt included. Wash & fold $2/lb, free pickup & delivery in Brampton & Mississauga. 24–48h turnaround.",
  // No keywords meta tag. Google ignored it for ranking in 2009 and has said
  // so publicly; Bing treats a stuffed one as a spam signal. Removed 2 Nov
  // 2026 at the client's request. Please don't reintroduce it.
  openGraph: {
    type: "website",
    siteName: BUSINESS_NAME,
    title: `${BUSINESS_NAME} — Laundry & Dry Cleaning Pickup & Delivery`,
    description: "Dry clean 5 pieces for $50 flat — blanket included. Wash & fold $2/lb, free pickup & delivery in Brampton & Mississauga.",
    url: PROD_URL,
    locale: "en_CA",
    images: [{ url: "/images/starex/01_homepage_without_copy_v1.jpg", width: 1600, height: 854, alt: BUSINESS_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${BUSINESS_NAME} — Laundry & Dry Cleaning Pickup & Delivery`,
    description: "Laundry at $2/lb, $40 minimum order value. Serving Brampton & Mississauga.",
    images: ["/images/starex/01_homepage_without_copy_v1.jpg"],
  },
  robots: { index: true, follow: true },
  // Default for pages that don't set their own alternates.canonical (notably
  // the homepage, app/page.tsx, which has no metadata export at all) — points
  // search engines at the one canonical hostname now that both the apex
  // domain and www resolve to identical live content.
  alternates: { canonical: "/" },
  // ChatGPT Business Hub ownership check (client, 25 Dec 2026). Confirmed
  // against the published format: <meta name="business-profile-verification"
  // content="..."> is what the Hub issues, and the token is a base64url
  // 32-byte value, which is why it is 43 characters.
  //
  // Hardcoded, not read from an env var, deliberately. The token expired
  // 26 Dec 2026 19:22, and an env var would have needed someone to open
  // Vercel and redeploy before then — two secrets asked for on 24 Dec were
  // still unset on the 26th, so that route would have missed the window.
  // It is not a credential: it proves domain control to the issuer and is
  // meant to be readable by anyone who views source.
  //
  // Site-wide rather than homepage-only. The Hub checks the root URL, the
  // root layout covers it, and a stray tag on /pricing costs nothing.
  //
  // SAFE TO DELETE once the Hub shows the profile as verified.
  //
  // CHARACTER 26 IS A LOWERCASE L, NOT A CAPITAL I. It went live as a capital
  // I on 26 Dec, read off a screenshot, and the client caught it within the
  // hour: "Website has: ...DuIX7I... Correct is: ...DulX7I...". In the chat
  // font the two glyphs are indistinguishable. If this ever has to be
  // re-entered, get it as copied text, never from an image.
  other: {
    "business-profile-verification": "w3JIgSRDM4Qz2iARQ_y5RJxDulX7I-FRtbzuPTd7W2s",
  },
  // Search Console ownership. Only emitted once GOOGLE_SITE_VERIFICATION is
  // set; verifying through the GA property instead makes this unnecessary.
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      {/* Explicit <head> so the Analytics snippet lands in the served HTML.
          Search Console's Google Analytics verification reads the raw HTML
          and does not run the page's JavaScript. */}
      <head>
        <Analytics />
      </head>
      <body className="min-h-screen bg-[#FFFFFF] text-[#161616] antialiased font-body">
        <ScrollProgress />
        <PageLoader />
        <LayoutShell>{children}</LayoutShell>
      </body>
    </html>
  );
}
