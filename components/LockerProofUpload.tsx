"use client";

import { useRef, useState } from "react";
import { Camera, Check, Loader2, RefreshCw, ShieldCheck, AlertCircle } from "lucide-react";

/**
 * The photo that unlocks the code.
 *
 * Owner, 24 Dec 2026: "at last of the booking page there should be an option
 * of upload image ... proof in case he claims of stealing or smth ... after
 * uploading the image only the codelock will be generated."
 *
 * WHAT IT ASKS FOR, AND WHY NOT WHAT WAS LITERALLY SAID
 *
 * The instruction was a photo "of the locker where he has dropped clothes".
 * That photo cannot exist at this point in the journey: the code is what
 * opens the door, so at the moment this component is on screen she has not
 * been to the bank and there is nothing to photograph. Gating the code on a
 * picture of a locker she cannot yet open would gate it on nothing.
 *
 * So this asks for the thing she can actually photograph now and the thing
 * that is actually in dispute later -- the bag and its contents, before it
 * leaves her hands. "You said you sent four shirts" is the argument that
 * happens; a photograph of the closed door does not answer it.
 *
 * The photo of the closed door is the stronger evidence and it is NOT BUILT
 * YET. locker_proof_photos carries a `purpose` column with 'collected' and
 * 'returned' alongside 'dropoff' precisely so it can be added without a
 * migration, but nothing writes those rows today. Said plainly here so that
 * nobody reads this file and assumes the door is already covered.
 *
 * UPLOADS ON PICK, NOT ON SUBMIT
 *
 * A 4 MB upload inside the booking submit would add seconds to the one action
 * in the flow that must feel instant, and a failure there would look like a
 * failed booking. Uploading as soon as she chooses the file means the slow
 * part happens while she is still reading the page, and a failure is a
 * retryable message next to the picker rather than a lost order.
 */

const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif";
const MAX_BYTES = 8 * 1024 * 1024;

type Status =
  | { kind: "empty" }
  | { kind: "uploading" }
  | { kind: "done"; path: string }
  | { kind: "error"; message: string };

export default function LockerProofUpload({
  onChange,
}: {
  /** Called with the storage path once stored, or null when cleared. */
  onChange: (path: string | null) => void;
}) {
  const [status, setStatus] = useState<Status>({ kind: "empty" });
  const [preview, setPreview] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File) {
    if (file.size > MAX_BYTES) {
      setStatus({ kind: "error", message: "That photo is over 8 MB. Try again with a smaller one." });
      return;
    }

    // Local preview first. It is instant, it confirms she picked the right
    // picture, and it survives a failed upload so a retry does not mean
    // finding the photo again.
    setPreview(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setStatus({ kind: "uploading" });
    onChange(null);

    try {
      const body = new FormData();
      body.append("photo", file);
      const res = await fetch("/api/lockers/proof", { method: "POST", body });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.path) {
        setStatus({
          kind: "error",
          message: typeof data?.error === "string"
            ? data.error
            : "We couldn't upload that photo. Please try again.",
        });
        return;
      }
      setStatus({ kind: "done", path: data.path });
      onChange(data.path);
    } catch {
      setStatus({
        kind: "error",
        message: "We couldn't reach the server. Check your connection and try again.",
      });
    }
  }

  const done = status.kind === "done";
  const uploading = status.kind === "uploading";

  return (
    <div
      style={{
        marginBottom: 22,
        border: `1.5px solid ${done ? "#BBE3C1" : status.kind === "error" ? "#F3B5B5" : "#E4E4E7"}`,
        background: done ? "#F4FBF5" : "#FFFFFF",
        borderRadius: 14,
        padding: "16px 16px 14px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <ShieldCheck size={15} style={{ color: done ? "#2E7D32" : "#ED1D24", flexShrink: 0 }} aria-hidden />
        <label
          htmlFor="locker-proof-input"
          style={{
            fontFamily: "Poppins, sans-serif", fontWeight: 600,
            fontSize: "0.875rem", color: "#161616",
          }}
        >
          Photo of your bag <span style={{ color: "#ED1D24" }}>*</span>
        </label>
      </div>

      <p style={{
        color: "#6B6B6B", fontSize: "0.8rem", lineHeight: 1.6,
        margin: "0 0 12px", fontFamily: "Kodchasan, sans-serif",
      }}>
        Take a quick photo of what you&rsquo;re dropping off. It&rsquo;s your record of
        what you handed over, and ours &mdash; if anything is ever questioned, this is
        what we both look at. We&rsquo;ll send your door number and code as soon as
        it&rsquo;s uploaded.
      </p>

      <input
        id="locker-proof-input"
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        // Opens the camera straight away on a phone, which is where almost
        // every one of these is taken. Harmless on a desktop: it falls back
        // to the ordinary file picker.
        capture="environment"
        onChange={e => {
          const file = e.target.files?.[0];
          // Clear the input's value so picking the same file twice after an
          // error still fires a change event.
          e.target.value = "";
          if (file) void handleFile(file);
        }}
        style={{
          position: "absolute", width: 1, height: 1, padding: 0,
          margin: -1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap", border: 0,
        }}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="The bag you're dropping off"
            style={{
              width: 64, height: 64, objectFit: "cover", borderRadius: 10,
              border: "1px solid #E4E4E7", flexShrink: 0,
            }}
          />
        )}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          style={{
            display: "inline-flex", alignItems: "center", gap: 8,
            fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.85rem",
            padding: "10px 18px", borderRadius: 999,
            border: `1.5px solid ${done ? "#BBE3C1" : "#E4E4E7"}`,
            background: "#FFFFFF", color: "#161616",
            cursor: uploading ? "wait" : "pointer", opacity: uploading ? 0.6 : 1,
          }}
        >
          {uploading ? (
            <>
              <Loader2 size={14} style={{ animation: "spin 0.8s linear infinite" }} aria-hidden />
              Uploading…
            </>
          ) : done ? (
            <>
              <RefreshCw size={14} aria-hidden />
              Take a different photo
            </>
          ) : (
            <>
              <Camera size={14} aria-hidden />
              Add a photo
            </>
          )}
        </button>

        {done && (
          <span style={{
            display: "inline-flex", alignItems: "center", gap: 6,
            fontFamily: "Poppins, sans-serif", fontWeight: 600, fontSize: "0.8rem",
            color: "#2E7D32",
          }}>
            <Check size={14} aria-hidden />
            Saved
          </span>
        )}
      </div>

      {status.kind === "error" && (
        <p
          role="alert"
          style={{
            display: "flex", alignItems: "flex-start", gap: 7,
            margin: "12px 0 0", fontFamily: "Kodchasan, sans-serif",
            fontSize: "0.8rem", lineHeight: 1.55, color: "#C0392B",
          }}
        >
          <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
          {status.message}
        </p>
      )}
    </div>
  );
}
