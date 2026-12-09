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
]);

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MIN = 3;
const MAX = 40;

export type SlugResult =
  | { ok: true }
  | { ok: false; code: "format" | "reserved" | "profanity"; message: string };

/** Whole slug or any hyphen-separated token is on the list; never substring. */
export function isProfane(slug: string): boolean {
  return PROFANITY.has(slug) || slug.split("-").some((t) => PROFANITY.has(t));
}

/** Validates only; never rewrites the input (ORG-EC-03). */
export function validateSlug(slug: string): SlugResult {
  if (slug.length < MIN || slug.length > MAX || !SLUG_RE.test(slug)) {
    return {
      ok: false,
      code: "format",
      message:
        "Use 3–40 lowercase letters, numbers and single hyphens; no hyphen at the start or end.",
    };
  }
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
