import { describe, expect, it } from "vitest";
import { authErrorMessage } from "@/server/auth/error-messages";

describe("authErrorMessage", () => {
  it("AUTH-EC-02: an expired, invalid or used magic link (INVALID_TOKEN)", () => {
    expect(authErrorMessage("INVALID_TOKEN")).toBe(
      "This link has expired or was already used.",
    );
  });

  it("AUTH-EC-03: GitHub without a verified email", () => {
    expect(authErrorMessage("github_no_verified_email")).toBe(
      "Your GitHub account has no verified email. Add one on GitHub or sign in with an email link.",
    );
  });

  it("AUTH-EC-04: unverified OAuth email matching an existing account", () => {
    expect(authErrorMessage("account_not_linked")).toBe(
      "Sign in with your email link first, then connect GitHub/Google.",
    );
  });

  it("AUTH-EC-06: rate-limited magic-link request", () => {
    expect(authErrorMessage("RATE_LIMITED")).toBe(
      "Too many requests, try again later.",
    );
  });

  it("AUTH-EC-12: unverified OAuth email for a new user gets the generic copy", () => {
    expect(authErrorMessage("oauth_email_not_verified")).toBe(
      "Sign-in failed. Please try again.",
    );
  });

  it.each(["access_denied", "state_mismatch", "something_unknown", ""])(
    "OAuth cancelled, provider error or unknown code %j gets the generic copy",
    (code) => {
      expect(authErrorMessage(code)).toBe("Sign-in failed. Please try again.");
    },
  );

  it("no code → no message", () => {
    expect(authErrorMessage(null)).toBeNull();
  });
});
