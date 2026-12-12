import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { member, user } from "@/server/db/schema";
import { isDemoUser, requireMember, requireUser } from "@/server/auth/guards";
import { NotFoundError, UnauthorizedError } from "@/server/errors";
import { headersWith, signIn } from "../helpers/auth";
import { createOrgRow, createUser } from "../helpers/db";

async function rejection(p: Promise<unknown>): Promise<Error> {
  try {
    await p;
  } catch (e) {
    return e as Error;
  }
  throw new Error("expected rejection");
}

async function addMember(orgId: string, userId: string, role: string) {
  await db.insert(member).values({ organizationId: orgId, userId, role });
}

describe("guards", () => {
  it("requireUser returns the signed-in user", async () => {
    const { cookies, user: u } = await signIn("a@x.com");
    const got = await requireUser(headersWith(cookies));
    expect(got).toEqual({ id: u.id, email: "a@x.com", name: u.name });
  });

  it("requireUser rejects without a session", async () => {
    await expect(requireUser(new Headers())).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("Review focus 4: requireUser treats a session of a deleted user as signed out", async () => {
    const { cookies, user: u } = await signIn("a@x.com");
    await db.delete(user).where(eq(user.id, u.id));
    await expect(requireUser(headersWith(cookies))).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it("ORG-AC-06: requireMember reads the role from the database on every call", async () => {
    const u = await createUser();
    const org = await createOrgRow({ slug: "acme" });
    await addMember(org.id, u.id, "admin");
    const ok = await requireMember(u.id, "acme", "admin");
    expect(ok.org.id).toBe(org.id);
    expect(ok.member.role).toBe("admin");
    await db
      .update(member)
      .set({ role: "member" })
      .where(eq(member.userId, u.id));
    await expect(requireMember(u.id, "acme", "admin")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("ORG-AC-06: insufficient role is rejected", async () => {
    const u = await createUser();
    const org = await createOrgRow({ slug: "acme" });
    await addMember(org.id, u.id, "member");
    await expect(requireMember(u.id, "acme", "admin")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(requireMember(u.id, "acme", "member")).resolves.toBeTruthy();
  });

  it("ORG-EC-05: unknown org slug → not found", async () => {
    const u = await createUser();
    await expect(requireMember(u.id, "nope", "member")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("ORG-EC-07: a signed-in non-member gets not found (same as unknown org)", async () => {
    const u = await createUser();
    await createOrgRow({ slug: "acme" });
    const nonMember = await rejection(requireMember(u.id, "acme", "member"));
    const unknown = await rejection(requireMember(u.id, "nope", "member"));
    expect(nonMember).toBeInstanceOf(NotFoundError);
    expect(nonMember.constructor).toBe(unknown.constructor);
    expect(nonMember.message).toBe(unknown.message);
    const m = await createUser();
    const org2 = await createOrgRow({ slug: "beta" });
    await addMember(org2.id, m.id, "member");
    const lowRole = await rejection(requireMember(m.id, "beta", "admin"));
    expect(lowRole.constructor).toBe(unknown.constructor);
    expect(lowRole.message).toBe(unknown.message);
  });

  it("ORG-EC-08: a member removed mid-session fails the next requireMember", async () => {
    const { cookies, user: u } = await signIn("a@x.com");
    const org = await createOrgRow({ slug: "acme" });
    await addMember(org.id, u.id, "member");
    await expect(requireMember(u.id, "acme", "member")).resolves.toBeTruthy();
    await db.delete(member).where(eq(member.userId, u.id));
    await expect(requireUser(headersWith(cookies))).resolves.toBeTruthy();
    await expect(requireMember(u.id, "acme", "member")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("ORG-AC-12: isDemoUser is true for a member of an is_demo org", async () => {
    const demo = await createUser();
    const normal = await createUser();
    const loner = await createUser();
    const demoOrg = await createOrgRow({ slug: "demo", isDemo: true });
    const normalOrg = await createOrgRow({ slug: "acme" });
    await addMember(demoOrg.id, demo.id, "owner");
    await addMember(normalOrg.id, normal.id, "owner");
    expect(await isDemoUser(demo.id)).toBe(true);
    expect(await isDemoUser(normal.id)).toBe(false);
    expect(await isDemoUser(loner.id)).toBe(false);
  });
});
