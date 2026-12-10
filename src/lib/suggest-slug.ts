// Slug format rules shared by the client hint and the server's validateSlug
// (src/server/org/slug.ts), so there is one source of truth. Client-safe: no
// reserved list or profanity list here — those stay on the server.

/** 3–40 chars of a–z, 0–9 and single inner hyphens (ORG-EC-03). */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 40;
export const SLUG_FORMAT_MESSAGE =
  "Use 3–40 lowercase letters, numbers and single hyphens; no hyphen at the start or end.";

/** Format check only; null when the format is fine. Never rewrites. */
export function slugFormatError(slug: string): string | null {
  return slug.length < SLUG_MIN_LENGTH ||
    slug.length > SLUG_MAX_LENGTH ||
    !SLUG_PATTERN.test(slug)
    ? SLUG_FORMAT_MESSAGE
    : null;
}

/** Client-side hint only; the server validates and never rewrites (ORG-EC-03). */
export function suggestSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
}
