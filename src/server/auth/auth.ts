import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
// nextCookies only dynamically imports next/headers inside a request and
// returns early outside one (tests, scripts), so this file stays usable
// without Next. It must be the last plugin.
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { organization } from "better-auth/plugins/organization";
import { env } from "@/lib/env";
import { sendEmail } from "@/server/adapters/email";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { newId } from "@/server/ids";
import { isBlockedOrgPath } from "./blocked-org-paths";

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
 * validates the body. Steps run in order; later steps (Task 7: rate limit)
 * see the normalised email.
 */
async function beforeMagicLinkRequest(
  body: MagicLinkBody,
): Promise<MagicLinkBody> {
  if (typeof body.email !== "string") return body; // Better Auth rejects it.
  const email = normalizeEmail(body.email);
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
  baseURL: env.BETTER_AUTH_URL ?? `https://${env.VERCEL_URL}`,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  advanced: {
    database: { generateId: () => newId() },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (isBlockedOrgPath(ctx.path)) throw new APIError("NOT_FOUND");
      if (ctx.path === "/sign-in/magic-link" && ctx.body) {
        return { context: { body: await beforeMagicLinkRequest(ctx.body) } };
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
