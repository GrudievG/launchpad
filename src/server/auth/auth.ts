import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
// Documented exception to "src/server never imports next/*": Better Auth
// needs this plugin to set cookies from Server Actions.
// nextCookies only dynamically imports next/headers inside a request and
// returns early outside one (tests, scripts), so this file stays usable
// without Next. It must be the last plugin.
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { organization } from "better-auth/plugins/organization";
import { authBaseURL, env } from "@/lib/env";
import { sendEmail } from "@/server/adapters/email";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { newId } from "@/server/ids";
import { isBlockedAuthPath } from "./blocked-org-paths";
import { checkMagicLinkLimit, clientIp } from "./magic-link-limit";
import { mapGithubProfile, validateOAuthUserInfo } from "./oauth-policy";

const MAGIC_LINK_EXPIRES_IN_SECONDS = 15 * 60;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Where an expired/used magic link lands; Better Auth appends `error`. */
export function magicLinkErrorURL(email: string): string {
  return `/login?email=${encodeURIComponent(email)}`;
}

type MagicLinkBody = Record<string, unknown> & { email?: unknown };

/**
 * Request pipeline for POST /sign-in/magic-link, run before Better Auth
 * validates the body. Steps run in order; later steps (the rate limit) see
 * the normalised email.
 */
async function beforeMagicLinkRequest(
  body: MagicLinkBody,
  headers: Headers | undefined,
): Promise<MagicLinkBody> {
  if (typeof body.email !== "string") return body; // Better Auth rejects it.
  const email = normalizeEmail(body.email);
  // Before the endpoint runs: a limited request creates no token, sends no email.
  if ((await checkMagicLinkLimit(email, clientIp(headers))) === "limited")
    throw new APIError("TOO_MANY_REQUESTS", {
      code: "RATE_LIMITED",
      message: "Too many requests, try again later.",
    });
  return { ...body, email, errorCallbackURL: magicLinkErrorURL(email) };
}

async function sendMagicLink({ email, url }: { email: string; url: string }) {
  // ADR-0011: the user is waiting for this email, so it is sent in-request.
  const href = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  await sendEmail({
    to: email,
    subject: "Your Launchpad sign-in link",
    text: `Sign in to Launchpad:\n\n${url}\n\nThe link expires in 15 minutes and works once. If you didn't ask for it, ignore this email.`,
    html: `<p>Sign in to Launchpad:</p><p><a href="${href}">Sign in</a></p><p>Or paste this link into your browser:<br>${href}</p><p>The link expires in 15 minutes and works once. If you didn't ask for it, ignore this email.</p>`,
  });
}

export const auth = betterAuth({
  appName: "Launchpad",
  baseURL: authBaseURL(env),
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  advanced: {
    database: { generateId: () => newId() },
  },
  // Better Auth's built-in limiter (on in production) allows 5 magic-link
  // requests/min/IP. Our hook is the source of truth for the spec limits
  // (AUTH-EC-06/07), so the built-in one is off for this path only.
  //
  // Client IP (ours and Better Auth's) = the first x-forwarded-for entry. That
  // is safe on Vercel, which overwrites the header.
  rateLimit: { customRules: { "/sign-in/magic-link": false } },
  // OAuth errors (and other browser-flow errors) land on the login page with
  // `?error=<code>` instead of Better Auth's own /api/auth/error page.
  onAPIError: { errorURL: "/login" },
  socialProviders: {
    // Better Auth's default GitHub scopes are `read:user user:email`, so the
    // email list (with its `verified` flags) is readable.
    github: {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      // Swaps in a `.invalid` placeholder when GitHub has no email, so that
      // validateUserInfo refuses it. This is only safe while
      // `overrideUserInfoOnSignIn` stays off (the default) for GitHub: with it
      // on, a linked user's sign-in would write the placeholder (and
      // emailVerified=false) over their stored email.
      mapProfileToUser: mapGithubProfile,
    },
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  // Link a provider to an existing user only when the provider says the email
  // is verified: no provider is trusted blindly (AUTH-AC-05, AUTH-EC-04).
  account: {
    accountLinking: { enabled: true, trustedProviders: [] },
  },
  user: { validateUserInfo: validateOAuthUserInfo },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (isBlockedAuthPath(ctx.path)) throw new APIError("NOT_FOUND");
      if (ctx.path === "/sign-in/magic-link" && ctx.body) {
        return {
          context: {
            body: await beforeMagicLinkRequest(ctx.body, ctx.headers),
          },
        };
      }
    }),
  },
  plugins: [
    magicLink({
      expiresIn: MAGIC_LINK_EXPIRES_IN_SECONDS,
      sendMagicLink,
    }),
    organization({
      allowUserToCreateOrganization: false,
      schema: {
        organization: {
          additionalFields: {
            moderationMode: {
              type: ["off", "auto", "approve_all"],
              required: false,
              input: false,
              defaultValue: "auto",
            },
            wordBlocklist: {
              type: "string[]",
              required: false,
              input: false,
              defaultValue: [],
            },
            isDemo: {
              type: "boolean",
              required: false,
              input: false,
              defaultValue: false,
            },
          },
        },
      },
    }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;

export function getSession(headers: Headers): Promise<Session | null> {
  return auth.api.getSession({ headers });
}
