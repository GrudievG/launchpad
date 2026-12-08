import { GITHUB_NO_VERIFIED_EMAIL } from "./oauth-policy";

/**
 * Maps the `?error=<code>` Better Auth (and our hooks) put on `/login` to the
 * spec's copy (AUTH spec "UI states"). Unknown codes, OAuth cancellation
 * (`access_denied`), provider errors and AUTH-EC-12's
 * `oauth_email_not_verified` all get the generic message.
 */

const GENERIC = "Sign-in failed. Please try again.";

const messages: Record<string, string> = {
  // Better Auth 1.7.30's magic-link verify sends every expired, unknown or
  // already-consumed token to the error callback with `INVALID_TOKEN`
  // (AUTH-EC-02).
  INVALID_TOKEN: "This link has expired or was already used.",
  [GITHUB_NO_VERIFIED_EMAIL]:
    "Your GitHub account has no verified email. Add one on GitHub or sign in with an email link.",
  // Better Auth refuses to link an unverified provider email (AUTH-EC-04).
  account_not_linked:
    "Sign in with your email link first, then connect GitHub/Google.",
  // Our magic-link before-hook (AUTH-EC-06).
  RATE_LIMITED: "Too many requests, try again later.",
};

export function authErrorMessage(code: string | null): string | null {
  if (code === null) return null;
  return Object.hasOwn(messages, code) ? messages[code] : GENERIC;
}
