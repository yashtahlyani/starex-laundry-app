"use client";

import { useState } from "react";
import { Star, CheckCircle, ExternalLink, MessageSquare } from "lucide-react";
import { GOOGLE_REVIEWS } from "@/lib/site";
import { PHONE } from "@/lib/pricing";

export default function RatingCard({
  orderCode, currentRating, onRated,
}: { orderCode: string; currentRating: number | null; onRated: (rating: number) => void }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (currentRating != null) {
    // A rated order is the one moment a customer is already thinking about
    // the service, on a page they opened themselves. Until now this said
    // "Thanks for your feedback!" and stopped -- the business has 40 five-star
    // reviews and nothing on the site had ever asked for one.
    //
    // THE INVITATION IS NOT CONDITIONAL ON THE RATING, and that is deliberate.
    // Showing the review link only to people who rated highly is review
    // gating, which Google's own policy prohibits ("don't selectively solicit
    // positive reviews"), and a business whose profile is its main source of
    // new customers should not be risking it to win a few extra stars. So
    // everyone is asked. What changes with a low rating is what comes FIRST:
    // someone who had a bad time is offered the repair before the review
    // form, because that is the decent order to put them in -- and a shop
    // that fixes the problem usually earns the better review anyway.
    const unhappy = currentRating <= 3;
    const reviewUrl = GOOGLE_REVIEWS.writeReviewUrl || GOOGLE_REVIEWS.profileUrl;

    return (
      <div className="card rounded-2xl p-5" style={{ background: unhappy ? "#FFFBEB" : "#F0FDF4", border: `1px solid ${unhappy ? "rgba(245,158,11,0.35)" : "rgba(34,197,94,0.3)"}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <CheckCircle size={20} color={unhappy ? "#B45309" : "#16A34A"} style={{ flexShrink: 0 }} />
          <div>
            <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem", color: unhappy ? "#92400E" : "#166534" }}>
              {unhappy ? "Thanks for telling us." : "Thanks for your feedback!"}
            </p>
            <div style={{ display: "flex", gap: 2, marginTop: 4 }}>
              {[1, 2, 3, 4, 5].map(n => (
                <Star key={n} size={16}
                  fill={n <= currentRating ? (unhappy ? "#B45309" : "#166534") : "none"}
                  color={unhappy ? "#B45309" : "#166534"} />
              ))}
            </div>
          </div>
        </div>

        {unhappy && (
          <p style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", lineHeight: 1.6, color: "#92400E", margin: "12px 0 0" }}>
            That is not the standard we want. Tell us what went wrong below, or
            call {PHONE} and we will put it right.
          </p>
        )}

        {reviewUrl && (
          <div style={{ marginTop: 14, paddingTop: 14, borderTop: `1px solid ${unhappy ? "rgba(245,158,11,0.25)" : "rgba(34,197,94,0.22)"}` }}>
            <p style={{ fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", lineHeight: 1.6, color: "#6B6B6B", margin: "0 0 10px" }}>
              {unhappy
                ? "You are welcome to leave a public review either way."
                : "Would you share that on Google? It is how most people in Brampton find us."}
            </p>
            <a
              href={reviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                fontFamily: "Kodchasan, sans-serif", fontSize: "0.8125rem", fontWeight: 700,
                color: "#B30F14", textDecoration: "none",
                border: "1.5px solid #ED1D24", borderRadius: 10, padding: "9px 14px",
                background: "#FFFFFF",
              }}
            >
              <MessageSquare size={14} aria-hidden /> Write a Google review
              <ExternalLink size={13} aria-hidden />
            </a>
          </div>
        )}
      </div>
    );
  }

  async function submit(rating: number) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderCode)}/rating`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save your rating");
      onRated(rating);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card rounded-2xl p-5">
      <p style={{ fontFamily: "Poppins, sans-serif", fontWeight: 700, fontSize: "0.9375rem", color: "#161616", marginBottom: 4 }}>
        How was your order?
      </p>
      <p style={{ color: "#6B6B6B", fontSize: "0.8125rem", marginBottom: 14, fontFamily: "Kodchasan, sans-serif" }}>
        Tap a star to rate your experience.
      </p>
      <div style={{ display: "flex", gap: 6 }}>
        {[1, 2, 3, 4, 5].map(n => (
          <button
            key={n}
            type="button"
            disabled={submitting}
            onClick={() => submit(n)}
            onMouseEnter={() => setHovered(n)}
            onMouseLeave={() => setHovered(null)}
            aria-label={`Rate ${n} out of 5 stars`}
            style={{ background: "none", border: "none", padding: 4, cursor: submitting ? "not-allowed" : "pointer" }}
          >
            <Star size={26} fill={hovered != null && n <= hovered ? "#B30F14" : "none"} color={hovered != null && n <= hovered ? "#B30F14" : "#D4D4D8"} />
          </button>
        ))}
      </div>
      {error && <p style={{ color: "#EF4444", fontSize: "0.8rem", marginTop: 10, fontFamily: "Kodchasan, sans-serif" }}>{error}</p>}
    </div>
  );
}
