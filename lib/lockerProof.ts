/**
 * The drop-off proof photo: where it lives, and what counts as one.
 *
 * Shared between the upload route (which writes), the booking route (which
 * attaches one to an order and refuses to issue a code without it) and the
 * admin viewer (which mints a signed URL). Keeping the rules in one file is
 * the point: the upload route and the booking route must agree exactly on
 * what a valid path looks like, and two copies of a regex drift.
 *
 * WHAT THE PHOTO IS AND IS NOT
 *
 * It is a timestamped record of what the customer said she was handing over,
 * taken on her phone, before a code existed. It is strong evidence and it is
 * not a verdict -- it cannot show what actually went through the door, and
 * the Terms say so in those words rather than implying the camera settles
 * disputes. Writing that down here because the temptation, the first time
 * there is an argument, will be to treat the photo as proof of contents.
 */

export const PROOF_BUCKET = "locker-proof";

/** Where an upload lands before it belongs to an order. */
export const PROOF_PENDING_PREFIX = "pending/";

/** 8 MB. A modern phone photo is 2-5; this leaves room without inviting video. */
export const PROOF_MAX_BYTES = 8 * 1024 * 1024;

export type ProofImageType =
  | "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/heif";

const EXTENSIONS: Record<ProofImageType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
};

export function extensionForImage(type: ProofImageType): string {
  return EXTENSIONS[type];
}

/**
 * What the first bytes actually are.
 *
 * `Content-Type` on a multipart part is whatever the client typed. Trusting
 * it means a bucket that will hold an HTML file named .png, served from our
 * own storage domain -- so the magic numbers decide and the header is
 * ignored entirely.
 *
 * HEIC matters more than it looks: it is the default on every iPhone, and a
 * resident photographing a locker in a lobby is using a phone. Rejecting it
 * would mean rejecting most of the people this feature is for.
 */
export function sniffImageType(buf: Buffer | Uint8Array): ProofImageType | null {
  const b = buf instanceof Buffer ? buf : Buffer.from(buf);
  if (b.length < 12) return null;

  // JPEG: FF D8 FF
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
    b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a
  ) return "image/png";

  // WebP: "RIFF" .... "WEBP"
  if (b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }

  // HEIC/HEIF: ISO-BMFF box "ftyp" at offset 4, brand at 8.
  if (b.toString("ascii", 4, 8) === "ftyp") {
    const brand = b.toString("ascii", 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis"].includes(brand)) return "image/heic";
    if (["mif1", "msf1", "heif"].includes(brand)) return "image/heif";
  }

  return null;
}

/**
 * Whether a path the browser handed back is one this system wrote.
 *
 * The booking payload carries a storage path chosen by the upload route, and
 * a browser can send any string it likes. Without this check that string is
 * written into a database column and later handed to the storage API, so it
 * is pinned to exactly the shape the upload route produces: the pending
 * prefix, one UUID, one known extension, nothing else. No slashes beyond the
 * prefix, so no traversal, and no addressing another order's photo.
 */
const PROOF_PATH_RE =
  /^pending\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|heic|heif)$/;

export function isValidProofPath(path: unknown): path is string {
  return typeof path === "string" && PROOF_PATH_RE.test(path);
}
