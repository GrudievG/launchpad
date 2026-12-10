import type { BetterAuthOptions } from "better-auth";

/**
 * OAuth policy for GitHub and Google (AUTH-AC-03/04/05, AUTH-EC-03/04/12).
 *
 * Better Auth 1.7.30 already gives us most of it with
 * `accountLinking: { enabled: true, trustedProviders: [] }`:
 * - a verified provider email matching an existing user links a new account
 *   to that user (AUTH-AC-05);
 * - an unverified one is refused with `?error=account_not_linked` and nothing
 *   is linked (AUTH-EC-04).
 * What it does not do is refuse a *new* user whose provider email is not
 * verified (AUTH-EC-03 for GitHub, AUTH-EC-12 for any provider): it creates
 * them with `emailVerified: false`, or, when GitHub returns no email at all,
 * fails with the generic `email_not_found`. Nor does it refuse a linked GitHub
 * account whose GitHub email is no longer verified (AUTH-EC-03).
 */

/** `?error=` code for AUTH-EC-03; the login page maps it to the copy. */
export const GITHUB_NO_VERIFIED_EMAIL = "github_no_verified_email";

/** `?error=` code for AUTH-EC-12 (non-GitHub providers); generic copy. */
export const OAUTH_EMAIL_NOT_VERIFIED = "oauth_email_not_verified";

const GITHUB_NO_VERIFIED_EMAIL_MESSAGE =
  "Your GitHub account has no verified email. Add one on GitHub or sign in with an email link.";

/**
 * Stand-in address for a GitHub profile with no email at all. It only exists
 * so Better Auth reaches `validateUserInfo` (which refuses it, below) instead
 * of failing early with `email_not_found`. It is never stored: `.invalid` is
 * a reserved TLD, so it can't match a real user, and it is unverified, so it
 * can't be linked either.
 */
export function githubPlaceholderEmail(githubId: string | number): string {
  return `github-${githubId}@no-verified-email.invalid`;
}

/** GitHub `mapProfileToUser`: substitutes the placeholder when GitHub has no email. */
export function mapGithubProfile(profile: {
  id: string | number;
  email?: string | null;
}): { email?: string; emailVerified?: false } {
  if (profile.email) return {};
  return { email: githubPlaceholderEmail(profile.id), emailVerified: false };
}

type ValidateUserInfo = NonNullable<
  NonNullable<BetterAuthOptions["user"]>["validateUserInfo"]
>;

/**
 * `user.validateUserInfo`, for OAuth only. A refusal becomes
 * `?error=<code>` on the error URL (`/login`).
 * - `create-user`, any provider: the provider must mark the email verified,
 *   or nobody could claim an address before its owner (AUTH-EC-12). It runs
 *   inside the user+account transaction, so a refusal leaves no rows.
 * - `sign-in` of an already-linked GitHub account: GitHub must still report a
 *   verified email (AUTH-EC-03). The user can still sign in with a magic link.
 *   On `sign-in` Better Auth passes the fresh provider data, not the stored row.
 * - `link-account` needs no rule: Better Auth refuses unverified links itself
 *   (`account_not_linked`, AUTH-EC-04).
 * GitHub keeps its own code and copy (AUTH-EC-03) in both cases.
 */
export const validateOAuthUserInfo: ValidateUserInfo = ({ user, source }) => {
  if (source.method !== "oauth" || user.emailVerified === true) return;
  const isGithub = source.oauth?.providerId === "github";
  if (
    source.action === "create-user" ||
    (isGithub && source.action === "sign-in")
  )
    return isGithub
      ? {
          error: GITHUB_NO_VERIFIED_EMAIL,
          errorDescription: GITHUB_NO_VERIFIED_EMAIL_MESSAGE,
        }
      : {
          error: OAUTH_EMAIL_NOT_VERIFIED,
          errorDescription: "Sign-in failed. Please try again.",
        };
};
