import { count as sqlCount, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readOutbox } from "@/server/adapters/email";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import {
  account,
  member,
  organization,
  session,
  user,
  verification,
} from "@/server/db/schema";
import { createOrgRow } from "../helpers/db";
import {
  clearOutbox,
  cookiesFrom,
  openLatestMagicLink,
  outboxDir,
  post,
  requestMagicLink,
  sessionFor,
  signIn,
} from "../helpers/auth";

// AUTH-AC-10: the real email provider must never be reached in tests.
const resendSend = vi.hoisted(() => vi.fn());
const resendCtor = vi.hoisted(() => vi.fn());
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resendSend };
    constructor(...args: unknown[]) {
      resendCtor(...args);
    }
  },
}));

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function count(table: PgTable): Promise<number> {
  const [row] = await db.select({ n: sqlCount() }).from(table);
  return row.n;
}

beforeEach(async () => {
  await clearOutbox();
  resendSend.mockClear();
  resendCtor.mockClear();
});

describe("magic link sign-in", () => {
  it("AUTH-AC-01: a valid email gets one single-use, expiring link through the email adapter", async () => {
    const r = await requestMagicLink("a@x.com");
    expect(r.status).toBe(200);
    const mails = (await readOutbox(outboxDir())).filter(
      (m) => m.to === "a@x.com",
    );
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe("Your Launchpad sign-in link");
    expect(mails[0].text).toContain("/api/auth/magic-link/verify?token=");
    expect(mails[0].html).toContain("/api/auth/magic-link/verify?token=");
    const v = await db.select().from(verification);
    expect(v).toHaveLength(1);
    const ttl = v[0].expiresAt.getTime() - Date.now();
    expect(ttl).toBeLessThanOrEqual(900_000);
    expect(ttl).toBeGreaterThan(890_000);
  });

  it("AUTH-AC-02: opening the link signs in and creates a verified user", async () => {
    await requestMagicLink("new@x.com");
    const { cookies } = await openLatestMagicLink("new@x.com");
    const s = await sessionFor(cookies);
    expect(s?.user).toMatchObject({ email: "new@x.com", emailVerified: true });
  });

  it("AUTH-AC-02: user ids are UUID v7", async () => {
    const { cookies } = await signIn("v7@x.com");
    const s = await sessionFor(cookies);
    expect(s?.user.id).toMatch(UUID_V7);
    expect(s?.session.id).toMatch(UUID_V7);
  });

  it("AUTH-AC-07: signing out ends the session", async () => {
    const { cookies } = await signIn("a@x.com");
    expect(await sessionFor(cookies)).not.toBeNull();
    const r = await auth.handler(post("/sign-out", cookies));
    expect(r.status).toBe(200);
    expect(await sessionFor(cookies)).toBeNull();
  });

  it("AUTH-AC-08: first sign-in creates only user, account and session rows", async () => {
    await signIn("a@x.com");
    expect(await count(member)).toBe(0);
    expect(await count(organization)).toBe(0);
    expect(await count(user)).toBe(1);
    expect(await count(session)).toBe(1);
    // Better Auth 1.7.30: magic link creates no account row (OAuth does).
    expect(await count(account)).toBe(0);
  });

  it("AUTH-AC-10: in test/dev no real email is sent — the link only reaches the outbox", async () => {
    await requestMagicLink("a@x.com");
    expect(resendCtor).not.toHaveBeenCalled();
    expect(resendSend).not.toHaveBeenCalled();
    const mails = await readOutbox(outboxDir());
    expect(mails.map((m) => m.to)).toEqual(["a@x.com"]);
  });

  it("AUTH-EC-01: the link signs in only the browser that opens it", async () => {
    // Browser A is already signed in as someone else and requests the link.
    const { cookies: cookiesA } = await signIn("other@x.com");
    const r = await requestMagicLink("a@x.com", { cookies: cookiesA });
    expect(r.status).toBe(200);
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(cookiesFrom(r, cookiesA)).toBe(cookiesA);

    // Browser B (no cookies) opens it.
    const { cookies: cookiesB } = await openLatestMagicLink("a@x.com");
    const b = await sessionFor(cookiesB);
    expect(b?.user.email).toBe("a@x.com");

    // A is neither transferred nor upgraded.
    const a = await sessionFor(cookiesA);
    expect(a?.user.email).toBe("other@x.com");
    const rows = await db
      .select()
      .from(session)
      .where(eq(session.userId, b!.user.id));
    expect(rows).toHaveLength(1);
  });

  it("AUTH-EC-02: a used link redirects to /login with an error code and the email", async () => {
    await requestMagicLink("a@x.com");
    await openLatestMagicLink("a@x.com");
    const { response } = await openLatestMagicLink("a@x.com");
    expect(response.status).toBe(302);
    const loc = new URL(response.headers.get("location")!, "http://localhost");
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("error")).toBeTruthy();
    expect(loc.searchParams.get("email")).toBe("a@x.com");
  });

  it("AUTH-EC-02: an expired link redirects the same way", async () => {
    await requestMagicLink("a@x.com");
    await db
      .update(verification)
      .set({ expiresAt: new Date(Date.now() - 1000) });
    const { response, cookies } = await openLatestMagicLink("a@x.com");
    expect(response.status).toBe(302);
    const loc = new URL(response.headers.get("location")!, "http://localhost");
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("error")).toBeTruthy();
    expect(loc.searchParams.get("email")).toBe("a@x.com");
    expect(await sessionFor(cookies)).toBeNull();
  });

  it("AUTH-EC-09: signing in with the email of a deleted user creates a new user", async () => {
    const { user: u1 } = await signIn("a@x.com");
    await db.delete(user).where(eq(user.id, u1.id));
    const { user: u2 } = await signIn("a@x.com");
    expect(u2.id).not.toBe(u1.id);
  });

  it("AUTH-EC-10: sign-in does not depend on org state (bans are per org, enforced elsewhere)", async () => {
    const { user: u1 } = await signIn("member@x.com");
    await createOrgRow({ slug: "acme", ownerId: u1.id });
    const { cookies, user: u2 } = await signIn("member@x.com");
    expect(u2.id).toBe(u1.id);
    expect(await sessionFor(cookies)).not.toBeNull();
  });

  it("AUTH-EC-11: known and unknown emails get identical responses", async () => {
    await signIn("known@x.com");
    const a = await requestMagicLink("known@x.com");
    const b = await requestMagicLink("unknown@x.com");
    expect(a.status).toBe(b.status);
    expect(await a.json()).toEqual(await b.json());
  });

  it("Review focus 1: email case and whitespace map to one user", async () => {
    const { user: u1 } = await signIn("alice@example.com");
    const { user: u2 } = await signIn(" Alice@Example.COM ");
    expect(u2.id).toBe(u1.id);
    expect(await count(user)).toBe(1);
  });
});
