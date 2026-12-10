import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { account, session, user } from "@/server/db/schema";
import { BASE_URL, sessionFor, signIn } from "../helpers/auth";
import { count } from "../helpers/db";
import {
  oauthSignIn,
  stubOAuthProviders,
  type OAuthProfile,
} from "../helpers/oauth";

stubOAuthProviders();

function profile(overrides: Partial<OAuthProfile> = {}): OAuthProfile {
  return {
    id: "1001",
    email: "g@x.com",
    emailVerified: true,
    name: "Grace",
    ...overrides,
  };
}
const gh = profile;
const goo = profile;

/** The identity fields a refused OAuth attempt must not touch. */
async function identityOf(id: string) {
  const [row] = await db
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      image: user.image,
    })
    .from(user)
    .where(eq(user.id, id));
  return row;
}

function redirectOf(response: Response): URL {
  const location = response.headers.get("location");
  if (!location) throw new Error(`no redirect (status ${response.status})`);
  return new URL(location, BASE_URL);
}

describe("OAuth sign-in (GitHub, Google)", () => {
  it("AUTH-AC-03: GitHub sign-in creates the user on first sign-in", async () => {
    const { response, cookies } = await oauthSignIn(
      "github",
      gh({ email: "g@x.com", emailVerified: true }),
    );
    expect(redirectOf(response).pathname).toBe("/");
    expect((await sessionFor(cookies))?.user.email).toBe("g@x.com");
    expect(await count(user)).toBe(1);
    expect(await count(account)).toBe(1);
  });

  it("AUTH-AC-03: a second GitHub sign-in reuses the same user and account", async () => {
    const first = await oauthSignIn("github", gh());
    const firstUser = (await sessionFor(first.cookies))?.user.id;
    const second = await oauthSignIn("github", gh());
    expect((await sessionFor(second.cookies))?.user.id).toBe(firstUser);
    expect(await count(user)).toBe(1);
    expect(await count(account)).toBe(1);
  });

  it("AUTH-AC-04: Google sign-in creates the user on first sign-in", async () => {
    const { response, cookies } = await oauthSignIn(
      "google",
      goo({ id: "google-sub-1", email: "g@x.com", emailVerified: true }),
    );
    expect(redirectOf(response).pathname).toBe("/");
    expect((await sessionFor(cookies))?.user.email).toBe("g@x.com");
    expect(await count(user)).toBe(1);
    expect(await count(account)).toBe(1);
  });

  it("AUTH-AC-05: a verified OAuth email matching an existing user links a new account to the same user", async () => {
    const { user: u } = await signIn("a@x.com");
    const { cookies } = await oauthSignIn(
      "github",
      gh({ email: "a@x.com", emailVerified: true }),
    );
    expect((await sessionFor(cookies))?.user.id).toBe(u.id);
    expect(await count(user)).toBe(1);
    // Magic link creates no account row (AUTH-AC-08), so only the GitHub one.
    expect(await count(account)).toBe(1);
  });

  it("AUTH-AC-05: Google with a verified email links to the existing user too", async () => {
    const { user: u } = await signIn("a@x.com");
    const { cookies } = await oauthSignIn(
      "google",
      goo({ id: "google-sub-1", email: "A@X.com", emailVerified: true }),
    );
    expect((await sessionFor(cookies))?.user.id).toBe(u.id);
    expect(await count(user)).toBe(1);
    expect(await count(account)).toBe(1);
  });

  it("AUTH-EC-03: GitHub with no verified email is refused and creates nothing", async () => {
    const { response, cookies } = await oauthSignIn(
      "github",
      gh({ email: null, emailVerified: false }),
    );
    const to = redirectOf(response);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("github_no_verified_email");
    expect(await sessionFor(cookies)).toBeNull();
    expect(await count(user)).toBe(0);
    expect(await count(account)).toBe(0);
    expect(await count(session)).toBe(0);
  });

  it("AUTH-EC-03: GitHub whose only email is unverified is refused and creates nothing", async () => {
    const { response, cookies } = await oauthSignIn(
      "github",
      gh({ email: "g@x.com", emailVerified: false }),
    );
    const to = redirectOf(response);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("github_no_verified_email");
    expect(await sessionFor(cookies)).toBeNull();
    expect(await count(user)).toBe(0);
    expect(await count(account)).toBe(0);
    expect(await count(session)).toBe(0);
  });

  it("AUTH-EC-04: an unverified OAuth email matching an existing user is refused, no account linked", async () => {
    const { user: u } = await signIn("a@x.com");
    const before = await identityOf(u.id);
    const { response, cookies } = await oauthSignIn(
      "google",
      goo({ id: "google-sub-1", email: "a@x.com", emailVerified: false }),
    );
    const to = redirectOf(response);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("account_not_linked");
    expect(await sessionFor(cookies)).toBeNull();
    // Magic link creates no account row (AUTH-AC-08): nothing was linked.
    expect(await count(account)).toBe(0);
    expect(await count(user)).toBe(1);
    expect(await count(session)).toBe(1);
    expect(await identityOf(u.id)).toEqual(before);
  });

  it("AUTH-EC-04: GitHub with an unverified email matching an existing user is refused too", async () => {
    const { user: u } = await signIn("a@x.com");
    const before = await identityOf(u.id);
    const { response } = await oauthSignIn(
      "github",
      gh({ email: "a@x.com", emailVerified: false }),
    );
    const to = redirectOf(response);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("account_not_linked");
    expect(await count(account)).toBe(0);
    expect(await count(user)).toBe(1);
    expect(await count(session)).toBe(1);
    expect(await identityOf(u.id)).toEqual(before);
  });

  it("AUTH-EC-03: a linked GitHub account is refused when GitHub no longer has a verified email", async () => {
    const first = await oauthSignIn("github", gh({ emailVerified: true }));
    const u = (await sessionFor(first.cookies))?.user;
    if (!u) throw new Error("first GitHub sign-in produced no session");
    const before = await identityOf(u.id);
    for (const again of [
      gh({ emailVerified: false }),
      gh({ email: null, emailVerified: false }),
    ]) {
      const { response, cookies } = await oauthSignIn("github", again);
      const to = redirectOf(response);
      expect(to.pathname).toBe("/login");
      expect(to.searchParams.get("error")).toBe("github_no_verified_email");
      expect(await sessionFor(cookies)).toBeNull();
    }
    expect(await count(session)).toBe(1); // only the first sign-in's
    expect(await count(user)).toBe(1);
    expect(await count(account)).toBe(1);
    expect(await identityOf(u.id)).toEqual(before);
  });

  it("AUTH-EC-12: Google with an unverified email and no existing user is refused and creates nothing", async () => {
    const { response, cookies } = await oauthSignIn(
      "google",
      goo({ id: "google-sub-1", email: "new@x.com", emailVerified: false }),
    );
    const to = redirectOf(response);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("error")).toBe("oauth_email_not_verified");
    expect(await sessionFor(cookies)).toBeNull();
    expect(await count(user)).toBe(0);
    expect(await count(account)).toBe(0);
    expect(await count(session)).toBe(0);
  });
});
