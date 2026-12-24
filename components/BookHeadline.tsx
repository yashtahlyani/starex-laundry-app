"use client";

import { useEffect, useState } from "react";
import { MINIMUM_ORDER } from "@/lib/pricing";

/**
 * The line under the /book heading.
 *
 * It exists as its own component because of a conflict between two things
 * that both matter:
 *
 *   - The heading and this line have to be in the prerendered HTML. The rest
 *     of /book calls useSearchParams(), which puts it behind a Suspense
 *     boundary and out of the served markup entirely, so this is the only
 *     text on the page a non-JS crawler ever sees.
 *
 *   - For a resident arriving from the QR code on a locker bank, "on orders
 *     of $40 or more" is false, and it would sit directly above a green
 *     banner promising no minimum. One of the two would be lying.
 *
 * So the ordinary sentence is server-rendered (crawlers and every normal
 * visitor get it), and the locker wording is swapped in after mount by
 * reading the query string directly. Reading window.location rather than
 * useSearchParams is the point: useSearchParams here would drag the heading
 * back behind the Suspense boundary and undo the reason this component
 * exists.
 *
 * A little pop-in, in exchange for text that cannot be wrong.
 */
export default function BookHeadline() {
  // noMinimum comes from the bank's own waive_minimum column, not from the
  // fact that a locker slug resolved. The owner has agreed to waive the floor
  // in the residential buildings; the retail and mall hosts are still being
  // negotiated (24 Dec 2026), so a bank can legitimately keep it.
  const [site, setSite] = useState<{ building: string; noMinimum: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    let slug: string | null = null;
    try {
      slug = new URLSearchParams(window.location.search).get("locker");
    } catch {
      // A malformed query string is not a reason to show nothing.
      return;
    }
    if (!slug) return;

    // Resolved against the database rather than a constant, because which
    // buildings have a bank now changes without a deploy. An unknown slug
    // simply leaves the ordinary sentence in place, which is the safe
    // direction to fail: it states a minimum that does apply.
    fetch(`/api/lockers/${encodeURIComponent(slug.trim().toLowerCase())}`)
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (live && data?.building) {
          setSite({ building: data.building, noMinimum: data.noMinimum !== false });
        }
      })
      .catch(() => { /* ordinary sentence stands */ });

    return () => { live = false; };
  }, []);

  const style = {
    color: "#6B6B6B",
    fontSize: "1rem",
    lineHeight: 1.65,
    margin: 0,
    fontFamily: "Kodchasan, sans-serif",
  } as const;

  if (site) {
    return (
      <p style={style}>
        Collected from the locker bank at <strong style={{ color: "#161616" }}>{site.building}</strong> —{" "}
        {site.noMinimum
          ? <><strong style={{ color: "#161616" }}>no minimum order</strong>, even one shirt.</>
          : <>free pickup &amp; delivery on orders of ${MINIMUM_ORDER.standardCad} or more.</>}
      </p>
    );
  }

  return (
    <p style={style}>
      {/* The threshold is read from the price list, not typed: a second
          hand-written copy of a number is how this site has gone stale
          before. Says "or more" rather than "over" (the owner's word),
          because an order of exactly the minimum qualifies. */}
      Free pickup &amp; delivery across Brampton &amp; Mississauga on orders of ${MINIMUM_ORDER.standardCad} or more.
    </p>
  );
}
