import { slugFormatError } from "@/lib/suggest-slug";
import { PROFANITY } from "./profanity";

export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  // ORG-EC-01 list
  "admin",
  "api",
  "app",
  "login",
  "logout",
  "signup",
  "auth",
  "demo",
  "docs",
  "help",
  "settings",
  "static",
  "assets",
  "www",
  "mail",
  "support",
  "status",
  "blog",
  "pricing",
  "terms",
  "privacy",
  // Other first route segments of the app
  "orgs",
  "design", // internal primitives showcase (404 in production)
  // Next.js metadata routes: generated icon.tsx etc. are served without an
  // extension (/icon), so an org with that slug would lose its board (OQ-81)
  "icon",
  "apple-icon",
  "opengraph-image",
  "twitter-image",
]);

export type SlugResult =
  | { ok: true }
  | { ok: false; code: "format" | "reserved" | "profanity"; message: string };

/** Whole slug or any hyphen-separated token is on the list; never substring. */
export function isProfane(slug: string): boolean {
  return PROFANITY.has(slug) || slug.split("-").some((t) => PROFANITY.has(t));
}

/** Validates only; never rewrites the input (ORG-EC-03). */
export function validateSlug(slug: string): SlugResult {
  const formatError = slugFormatError(slug);
  if (formatError) return { ok: false, code: "format", message: formatError };
  if (RESERVED_SLUGS.has(slug)) {
    return {
      ok: false,
      code: "reserved",
      message: "This address is reserved.",
    };
  }
  if (isProfane(slug)) {
    return {
      ok: false,
      code: "profanity",
      message: "Please choose a different address.",
    };
  }
  return { ok: true };
}
