import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createOrgCore } from "@/actions/_lib/cores";
import { db } from "@/server/db/client";
import { boards, member, organization } from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";
import {
  ConflictError,
  ForbiddenError,
  RateLimitedError,
} from "@/server/errors";
import { createOrganization } from "@/server/org/create";
import { headersWith, sessionFor, signIn } from "../helpers/auth";
import { count, createOrgRow, createUser } from "../helpers/db";

async function orgIdOf(slug: string): Promise<string | undefined> {
  const [row] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, slug));
  return row?.id;
}

describe("createOrganization", () => {
  it("ORG-AC-01: creates org, owner member and default Feedback board", async () => {
    const u = await createUser();
    const { org, board } = await createOrganization(u.id, {
      name: "Acme",
      slug: "acme",
    });
    expect(org).toMatchObject({ name: "Acme", slug: "acme" });
    expect(
      await db.select().from(member).where(eq(member.organizationId, org.id)),
    ).toEqual([expect.objectContaining({ userId: u.id, role: "owner" })]);
    expect(await tenant(asOrgId(org.id)).boards.list()).toEqual([
      expect.objectContaining({
        id: board.id,
        name: "Feedback",
        slug: "feedback",
        isDefault: true,
      }),
    ]);
  });

  it("ORG-AC-02: the action sets the active org and redirects to /admin/<slug>", async () => {
    const { cookies } = await signIn("a@x.com");
    const r = await createOrgCore(headersWith(cookies), {
      name: "Acme",
      slug: "acme",
    });
    expect(r).toEqual({
      ok: true,
      data: { slug: "acme", redirectTo: "/admin/acme" },
    });
    const id = await orgIdOf("acme");
    expect(id).toBeDefined();
    expect((await sessionFor(cookies))?.session.activeOrganizationId).toBe(id);
  });

  it("ORG-AC-03: a created org has moderation auto, empty blocklist, not demo", async () => {
    const u = await createUser();
    const { org } = await createOrganization(u.id, {
      name: "Acme",
      slug: "acme",
    });
    const [row] = await db
      .select()
      .from(organization)
      .where(eq(organization.id, org.id));
    expect(row).toMatchObject({
      moderationMode: "auto",
      wordBlocklist: [],
      isDemo: false,
    });
  });

  it("ORG-AC-12: a demo user cannot create an org", async () => {
    const u = await createUser();
    await createOrgRow({ slug: "demo-org", isDemo: true, ownerId: u.id });
    const err = createOrganization(u.id, { name: "X", slug: "xyz" });
    await expect(err).rejects.toBeInstanceOf(ForbiddenError);
    await expect(err).rejects.toMatchObject({
      code: "forbidden",
      message: "Disabled in the shared demo",
    });
    expect(await count(organization)).toBe(1);
  });

  it("ORG-EC-01: reserved slug rejected with a field error", async () => {
    const { cookies } = await signIn("a@x.com");
    const r = await createOrgCore(headersWith(cookies), {
      name: "Admin",
      slug: "admin",
    });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: "invalid",
        fieldErrors: { slug: "This address is reserved." },
      }),
    });
    expect(await count(organization)).toBe(0);
  });

  it("ORG-EC-03: invalid slug rejected, never rewritten", async () => {
    const { cookies } = await signIn("a@x.com");
    const r = await createOrgCore(headersWith(cookies), {
      name: "Acme",
      slug: "Acme",
    });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: "invalid",
        fieldErrors: { slug: expect.any(String) },
      }),
    });
    expect(await orgIdOf("acme")).toBeUndefined();
    expect(await count(organization)).toBe(0);
  });

  it("ORG-EC-04: two concurrent creators of one slug — one wins, the loser sees Slug taken, no partial rows", async () => {
    const u1 = await createUser();
    const u2 = await createUser();
    const s = { name: "Acme", slug: "acme" };
    const results = await Promise.allSettled([
      createOrganization(u1.id, s),
      createOrganization(u2.id, s),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictError);
    expect(rejected[0].reason).toMatchObject({
      field: "slug",
      message: "Slug taken",
    });
    expect(await count(organization)).toBe(1);
    expect(await count(member)).toBe(1);
    expect(await count(boards)).toBe(1);
  });

  it("ORG-EC-04: the action maps Slug taken to a slug field error", async () => {
    const other = await createUser();
    await createOrganization(other.id, { name: "Acme", slug: "acme" });
    const { cookies } = await signIn("a@x.com");
    const r = await createOrgCore(headersWith(cookies), {
      name: "Acme 2",
      slug: "acme",
    });
    expect(r).toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: "Slug taken",
        fieldErrors: { slug: "Slug taken" },
      },
    });
    expect(await count(organization)).toBe(1);
  });

  it("ORG-EC-10: the slug of a deleted org can be used again", async () => {
    const u = await createUser();
    const { org } = await createOrganization(u.id, {
      name: "Acme",
      slug: "acme",
    });
    await db.delete(organization).where(eq(organization.id, org.id));
    const again = await createOrganization(u.id, {
      name: "Acme again",
      slug: "acme",
    });
    expect(again.org.slug).toBe("acme");
    expect(again.org.id).not.toBe(org.id);
    expect(await count(organization)).toBe(1);
  });

  it("ORG-EC-11: the 6th org created by one user in a day is refused", async () => {
    const u = await createUser();
    for (let i = 1; i <= 5; i++)
      await createOrganization(u.id, { name: `Org ${i}`, slug: `org-${i}` });
    const sixth = createOrganization(u.id, { name: "Org 6", slug: "org-6" });
    await expect(sixth).rejects.toBeInstanceOf(RateLimitedError);
    await expect(sixth).rejects.toMatchObject({
      code: "rate_limited",
      message: "Too many organizations created today.",
    });
    expect(await count(organization)).toBe(5);
    // The limit is per user: someone else can still create one.
    const other = await createUser();
    await expect(
      createOrganization(other.id, { name: "Other", slug: "other" }),
    ).resolves.toBeTruthy();
  });

  it("ORG-EC-11: invalid attempts don't use up the daily quota", async () => {
    const u = await createUser();
    for (const slug of ["admin", "api", "login"])
      await expect(
        createOrganization(u.id, { name: "X", slug }),
      ).rejects.toMatchObject({ code: "invalid" });
    for (let i = 1; i <= 5; i++)
      await createOrganization(u.id, { name: `Org ${i}`, slug: `org-${i}` });
    expect(await count(organization)).toBe(5);
  });

  it("ORG-EC-11: attempts on a taken slug don't use up the daily quota", async () => {
    const other = await createUser();
    await createOrganization(other.id, { name: "Acme", slug: "acme" });
    const u = await createUser();
    for (let i = 0; i < 5; i++) {
      const taken = createOrganization(u.id, { name: "Acme", slug: "acme" });
      await expect(taken).rejects.toBeInstanceOf(ConflictError);
      await expect(taken).rejects.toMatchObject({
        field: "slug",
        message: "Slug taken",
      });
    }
    for (let i = 1; i <= 5; i++)
      await createOrganization(u.id, { name: `Org ${i}`, slug: `org-${i}` });
    expect(await count(organization)).toBe(6);
  });

  it("ORG-AC-01: an empty or too-long name gets a human-readable field error", async () => {
    const { cookies } = await signIn("a@x.com");
    const cases = [
      { name: "   ", message: "Enter a name." },
      { name: "a".repeat(81), message: "Name must be 80 characters or fewer." },
    ];
    for (const { name, message } of cases) {
      const r = await createOrgCore(headersWith(cookies), {
        name,
        slug: "acme",
      });
      expect(r).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { name: message },
        }),
      });
    }
  });

  it("Review focus 5: whitespace-only or 81-char names are rejected", async () => {
    const { cookies } = await signIn("a@x.com");
    for (const name of ["   ", "", ` ${"a".repeat(81)} `]) {
      const r = await createOrgCore(headersWith(cookies), {
        name,
        slug: "acme",
      });
      expect(r).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { name: expect.any(String) },
        }),
      });
    }
    // 80 chars after trim is still fine, and is stored trimmed.
    const ok = await createOrgCore(headersWith(cookies), {
      name: `  ${"a".repeat(80)}  `,
      slug: "acme",
    });
    expect(ok.ok).toBe(true);
    const [row] = await db.select().from(organization);
    expect(row.name).toBe("a".repeat(80));
    expect(await count(organization)).toBe(1);
  });

  it("AUTH-AC-09: createOrgCore without a session is rejected", async () => {
    const r = await createOrgCore(new Headers(), {
      name: "Acme",
      slug: "acme",
    });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "unauthorized" }),
    });
    expect(await count(organization)).toBe(0);
  });

  it("fails closed when the rate limiter errors", async () => {
    const { setRateLimiterForTests } =
      await import("@/server/adapters/rate-limit");
    setRateLimiterForTests({
      limit: () => Promise.reject(new Error("redis down")),
    });
    const u = await createUser();
    await expect(
      createOrganization(u.id, { name: "Acme", slug: "acme" }),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(await count(organization)).toBe(0);
  });
});
