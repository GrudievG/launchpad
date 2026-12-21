import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { renameOrgCore, switchOrgCore } from "@/actions/_lib/cores";
import { orgTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { member, organization } from "@/server/db/schema";
import { requireMember } from "@/server/auth/guards";
import { moderationSettingsView } from "@/server/moderation/settings";
import { listMyOrgs, resolveAdminLanding } from "@/server/org/queries";
import { createOrganization } from "@/server/org/create";
import { headersWith, sessionFor, signIn } from "../helpers/auth";
import { createUser } from "../helpers/db";

async function orgRow(slug: string) {
  const [row] = await db
    .select()
    .from(organization)
    .where(eq(organization.slug, slug));
  return row;
}

async function addMember(
  orgId: string,
  userId: string,
  role: "owner" | "admin" | "member",
) {
  await db.insert(member).values({ organizationId: orgId, userId, role });
}

describe("org switcher", () => {
  it("ORG-AC-05: the switcher lists exactly the user's orgs", async () => {
    const u = await createUser();
    const other = await createUser();
    // Created out of name order to prove the ordering.
    const { org: beta } = await createOrganization(other.id, {
      name: "Beta",
      slug: "beta",
    });
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    await createOrganization(other.id, { name: "Gamma", slug: "gamma" });
    await addMember(beta.id, u.id, "member");

    const orgs = await listMyOrgs(u.id);
    expect(orgs.map((o) => o.slug)).toEqual(["acme", "beta"]);
    expect(orgs).toEqual([
      expect.objectContaining({ name: "Acme", slug: "acme", role: "owner" }),
      expect.objectContaining({ name: "Beta", slug: "beta", role: "member" }),
    ]);
  });

  it("ORG-AC-05: switching sets the active org and returns /admin/<slug>", async () => {
    const { cookies, user } = await signIn("a@x.com");
    await createOrganization(user.id, { name: "Acme", slug: "acme" });
    const { org: beta } = await createOrganization(user.id, {
      name: "Beta",
      slug: "beta",
    });

    const r = await switchOrgCore(headersWith(cookies), { orgSlug: "beta" });
    expect(r).toEqual({ ok: true, data: { redirectTo: "/admin/beta" } });
    expect((await sessionFor(cookies))?.session.activeOrganizationId).toBe(
      beta.id,
    );
  });

  it("ORG-AC-05: switching to an org the user isn't a member of → not_found", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const { org: acme } = await createOrganization(user.id, {
      name: "Acme",
      slug: "acme",
    });
    await switchOrgCore(headersWith(cookies), { orgSlug: "acme" });
    const other = await createUser();
    await createOrganization(other.id, { name: "Gamma", slug: "gamma" });

    const r = await switchOrgCore(headersWith(cookies), { orgSlug: "gamma" });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "not_found" }),
    });
    expect((await sessionFor(cookies))?.session.activeOrganizationId).toBe(
      acme.id,
    );
  });
});

describe("admin landing", () => {
  it("ORG-EC-09: an active org the user left is ignored when landing", async () => {
    const u = await createUser();
    const { org: acme } = await createOrganization(u.id, {
      name: "Acme",
      slug: "acme",
    });
    await createOrganization(u.id, { name: "Beta", slug: "beta" });
    // Still a member: the active org wins over the first org by name.
    const { org: zeta } = await createOrganization(u.id, {
      name: "Zeta",
      slug: "zeta",
    });
    expect(await resolveAdminLanding(u.id, zeta.id)).toBe("zeta");

    await db
      .delete(member)
      .where(and(eq(member.organizationId, acme.id), eq(member.userId, u.id)));
    expect(await resolveAdminLanding(u.id, acme.id)).toBe("beta");
  });

  it("ORG-EC-09: no memberships → null (empty state)", async () => {
    const u = await createUser();
    const other = await createUser();
    const { org } = await createOrganization(other.id, {
      name: "Acme",
      slug: "acme",
    });
    expect(await resolveAdminLanding(u.id, null)).toBeNull();
    // An active org pointing at an org the user never belonged to.
    expect(await resolveAdminLanding(u.id, org.id)).toBeNull();
  });
});

describe("org settings", () => {
  it("ORG-AC-10: an admin can rename the org", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const owner = await createUser();
    const { org } = await createOrganization(owner.id, {
      name: "Acme",
      slug: "acme",
    });
    await addMember(org.id, user.id, "admin");

    const r = await renameOrgCore(headersWith(cookies), {
      orgSlug: "acme",
      name: "  Acme Inc  ",
    });
    // The public board caches the org name under org:{id} (design §5.6).
    expect(r).toEqual({
      ok: true,
      data: { name: "Acme Inc" },
      tags: [orgTag(org.id)],
    });
    expect(await orgRow("acme")).toMatchObject({
      id: org.id,
      name: "Acme Inc",
      slug: "acme",
    });
  });

  it("ORG-AC-10: an empty or too-long new name gets a human-readable field error", async () => {
    const { cookies, user } = await signIn("a@x.com");
    await createOrganization(user.id, { name: "Acme", slug: "acme" });
    const cases = [
      { name: "", message: "Enter a name." },
      { name: "a".repeat(81), message: "Name must be 80 characters or fewer." },
    ];
    for (const { name, message } of cases) {
      const r = await renameOrgCore(headersWith(cookies), {
        orgSlug: "acme",
        name,
      });
      expect(r).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { name: message },
        }),
        tags: [],
      });
    }
    expect((await orgRow("acme")).name).toBe("Acme");
  });

  it("ORG-AC-10: a member cannot rename the org", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const owner = await createUser();
    const { org } = await createOrganization(owner.id, {
      name: "Acme",
      slug: "acme",
    });
    await addMember(org.id, user.id, "member");

    const r = await renameOrgCore(headersWith(cookies), {
      orgSlug: "acme",
      name: "Hijacked",
    });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "not_found" }),
      tags: [],
    });
    expect((await orgRow("acme")).name).toBe("Acme");
  });

  it("ORG-AC-07: the rename action rejects a slug field and the slug never changes", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const { org } = await createOrganization(user.id, {
      name: "Acme",
      slug: "acme",
    });

    const r = await renameOrgCore(headersWith(cookies), {
      orgSlug: "acme",
      name: "Acme Inc",
      slug: "new",
    });
    expect(r).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "invalid" }),
      tags: [],
    });
    expect(await orgRow("acme")).toMatchObject({ id: org.id, name: "Acme" });
    expect(await orgRow("new")).toBeUndefined();
  });
});

describe("moderation settings card", () => {
  it("MOD-AC-08: members see the moderation settings read-only (no form action rendered for role member)", async () => {
    const owner = await createUser();
    const viewer = await createUser();
    const { org } = await createOrganization(owner.id, {
      name: "Acme",
      slug: "acme",
    });
    await addMember(org.id, viewer.id, "member");

    const asMember = await requireMember(viewer.id, "acme", "member");
    expect(moderationSettingsView(asMember.org, asMember.member.role)).toEqual({
      editable: false,
      mode: "auto",
      blocklist: [],
    });
    const asOwner = await requireMember(owner.id, "acme", "member");
    expect(
      moderationSettingsView(asOwner.org, asOwner.member.role).editable,
    ).toBe(true);
  });
});
