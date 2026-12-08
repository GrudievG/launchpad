import type { BetterAuthOptions } from "better-auth";

/**
 * OAuth policy for GitHub and Google (AUTH-AC-03/04/05, AUTH-EC-03/04).
 *
 * Better Auth 1.7.30 already gives us most of it with
 * `accountLinking: { enabled: true, trustedProviders: [] }`:
 * - a verified provider email matching an existing user links a new account
 *   to that user (AUTH-AC-05);
 * - an unverified one is refused with `?error=account_not_linked` and nothing
 *   is linked (AUTH-EC-04).
 * What it does not do is refuse a *new* GitHub user without a verified email
 * (AUTH-EC-03): it creates them with `emailVerified: false`, or, when GitHub
 * returns no email at all, fails with the generic `email_not_found`.
 */

/** `?error=` code for AUTH-EC-03; the login page maps it to the copy. */
export const GITHUB_NO_VERIFIED_EMAIL = "github_no_verified_email";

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
 * `user.validateUserInfo`: a GitHub sign-in may only create a user when GitHub
 * marks the email verified (AUTH-EC-03). It runs inside the user+account
 * transaction, so a refusal leaves no rows; Better Auth redirects to the error
 * URL with `?error=github_no_verified_email`.
 *
 * Google's unverified emails are not refused here: the spec only constrains
 * linking (AUTH-EC-04), which Better Auth already enforces.
 */
export const validateOAuthUserInfo: ValidateUserInfo = ({ user, source }) => {
  if (
    source.method === "oauth" &&
    source.oauth?.providerId === "github" &&
    source.action === "create-user" &&
    user.emailVerified !== true
  )
    return {
      error: GITHUB_NO_VERIFIED_EMAIL,
      errorDescription: GITHUB_NO_VERIFIED_EMAIL_MESSAGE,
    };
};
