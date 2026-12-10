import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll } from "vitest";
import { auth } from "@/server/auth/auth";
import { cookiesFrom, headersWith, post } from "./auth";

export type OAuthProvider = "github" | "google";

export type OAuthProfile = {
  id: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
};

/**
 * Stubs GitHub's and Google's HTTP endpoints. Any other outgoing HTTP request
 * fails the test (no real network in tests).
 */
const server = setupServer();

/** Starts the provider stubs for the calling test file only. */
export function stubOAuthProviders(): void {
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());
}

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/**
 * An id_token shaped like Google's. Better Auth 1.7.30 only decodes it in the
 * authorization-code flow (it came straight from Google's token endpoint), so
 * the signature is not checked and a dummy one is enough.
 */
function googleIdToken(profile: OAuthProfile): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    sub: profile.id,
    name: profile.name,
    email_verified: profile.emailVerified,
    iat: now,
    exp: now + 3600,
    ...(profile.email === null ? {} : { email: profile.email }),
  };
  return `${base64url({ alg: "RS256", kid: "test", typ: "JWT" })}.${base64url(claims)}.c2ln`;
}

function stubProvider(provider: OAuthProvider, profile: OAuthProfile): void {
  if (provider === "github") {
    server.use(
      http.post("https://github.com/login/oauth/access_token", () =>
        HttpResponse.json({
          access_token: "gh-access-token",
          token_type: "bearer",
          scope: "read:user,user:email",
        }),
      ),
      // A private email: /user has none, /user/emails carries it.
      http.get("https://api.github.com/user", () =>
        HttpResponse.json({
          id: Number(profile.id),
          login: `login-${profile.id}`,
          name: profile.name,
          email: null,
          avatar_url: "https://avatars.githubusercontent.com/u/1",
        }),
      ),
      http.get("https://api.github.com/user/emails", () =>
        HttpResponse.json(
          profile.email === null
            ? []
            : [
                {
                  email: profile.email,
                  primary: true,
                  verified: profile.emailVerified,
                  visibility: "private",
                },
              ],
        ),
      ),
    );
    return;
  }
  server.use(
    http.post("https://oauth2.googleapis.com/token", () =>
      HttpResponse.json({
        access_token: "google-access-token",
        token_type: "Bearer",
        expires_in: 3599,
        scope: "openid email profile",
        id_token: googleIdToken(profile),
      }),
    ),
  );
}

/**
 * Runs a full OAuth round trip against Better Auth: POST /sign-in/social,
 * then the provider "redirects back" to /callback/<provider> with the state
 * from the authorization URL. Returns the callback response (a redirect) and
 * the browser's cookies afterwards. `callbackURL` is where the user started
 * sign-in (the login page's safe return-to).
 */
export async function oauthSignIn(
  provider: OAuthProvider,
  profile: OAuthProfile,
  cookies = "",
  callbackURL = "/",
): Promise<{ response: Response; cookies: string }> {
  stubProvider(provider, profile);
  const started = await auth.handler(
    post("/sign-in/social", cookies, { provider, callbackURL }),
  );
  if (started.status !== 200)
    throw new Error(`/sign-in/social failed: ${started.status}`);
  const { url } = (await started.json()) as { url: string };
  const authorizationURL = new URL(url);
  const state = authorizationURL.searchParams.get("state");
  const redirectURI = authorizationURL.searchParams.get("redirect_uri");
  if (!state || !redirectURI)
    throw new Error(`no state/redirect_uri in ${url}`);
  const jar = cookiesFrom(started, cookies);

  const callback = new URL(redirectURI);
  callback.searchParams.set("code", "test-code");
  callback.searchParams.set("state", state);
  const response = await auth.handler(
    new Request(callback, { method: "GET", headers: headersWith(jar) }),
  );
  return { response, cookies: cookiesFrom(response, jar) };
}
