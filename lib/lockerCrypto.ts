import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

/**
 * Encryption at rest for locker NetCodes.
 *
 * A locker code is a live PIN on a door in a building lobby. It needs to be
 * recoverable — "I lost the WhatsApp, send it again" will be the most common
 * support request this product gets, and regenerating instead returns the same
 * digits while spending another credit, so resend must read the database.
 *
 * So: reversible, but not sitting in plain text in a table that admin scripts,
 * CSV exports and ad-hoc queries all touch. AES-256-GCM, authenticated, with a
 * per-row IV.
 *
 * Scope of the protection, stated honestly: this defends against the code
 * leaking through something that reads rows — an export, a log line, a query
 * run in a support session, a backup. It does not defend against an attacker
 * who already has the server's environment, because they have the key too.
 * That is the right trade for this threat: the realistic leak is a careless
 * SELECT, not a compromised host.
 */

const DEV_FALLBACK = "starex-locker-dev-only-not-a-secret";

function keyMaterial(): { key: Buffer; isDev: boolean } {
  const secret = process.env.LOCKER_CODE_SECRET?.trim();

  if (!secret) {
    // Without a Codelocks key nothing real is being protected: every code is
    // a stub that opens no door, and refusing to run would block the whole
    // journey from being built and demonstrated. With a Codelocks key the
    // codes are real and a missing secret is a hard failure, not a warning.
    if (process.env.CODELOCKS_API_KEY?.trim()) {
      throw new Error(
        "LOCKER_CODE_SECRET must be set whenever CODELOCKS_API_KEY is set — " +
        "real locker codes may not be stored under the development fallback key."
      );
    }
    return { key: createHash("sha256").update(DEV_FALLBACK).digest(), isDev: true };
  }

  if (secret.length < 24) {
    throw new Error("LOCKER_CODE_SECRET is too short — use at least 24 characters.");
  }
  return { key: createHash("sha256").update(secret).digest(), isDev: false };
}

/** `v1.<iv>.<tag>.<ciphertext>`, all base64url. */
export function encryptCode(code: string): string {
  const { key } = keyMaterial();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    enc.toString("base64url"),
  ].join(".");
}

/**
 * Returns null rather than throwing on anything malformed or tampered with.
 * A support page that 500s because one historic row cannot be decrypted is
 * worse than one that shows "code unavailable — reissue" for that row.
 */
export function decryptCode(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const parts = stored.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") return null;
  try {
    const { key } = keyMaterial();
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[2], "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(parts[3], "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

/** For support: "the one ending 47". Safe to store and display in clear. */
export function codeLast2(code: string): string {
  return code.slice(-2);
}
