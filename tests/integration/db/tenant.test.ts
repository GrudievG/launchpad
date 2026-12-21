import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { boards, endUserProfiles, type NewBoard } from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";
import { createOrgRow, createUser } from "../helpers/db";

async function twoOrgsWithABoardEach() {
  const a = await createOrgRow({ slug: "org-a" });
  const b = await createOrgRow({ slug: "org-b" });
  await db.insert(boards).values([
    {
      organizationId: a.id,
      name: "Feedback",
      slug: "feedback",
      isDefault: true,
    },
    {
      organizationId: b.id,
      name: "Feedback",
      slug: "feedback",
      isDefault: true,
    },
  ]);
  return { a, b };
}

describe("tenant helpers", () => {
  it("ORG-AC-09: tenant helpers only return rows of their organization", async () => {
    const { a, b } = await twoOrgsWithABoardEach();

    const listA = await tenant(asOrgId(a.id)).boards.list();
    expect(listA.map((x) => x.organizationId)).toEqual([a.id]);

    const defB = await tenant(asOrgId(b.id)).boards.findDefault();
    expect(defB?.organizationId).toBe(b.id);
  });

  it("ORG-AC-09: tenant insert always writes the helper's organization id", async () => {
    const { a, b } = await twoOrgsWithABoardEach();

    const created = await tenant(asOrgId(a.id)).boards.insert({
      name: "X",
      slug: "x",
      isDefault: false,
    });
    expect(created.organizationId).toBe(a.id);

    // Even a smuggled organizationId (bypassing the type) is overwritten.
    const smuggled = await tenant(asOrgId(a.id)).boards.insert({
      name: "Y",
      slug: "y",
      isDefault: false,
      organizationId: b.id,
    } as Omit<NewBoard, "organizationId">);
    expect(smuggled.organizationId).toBe(a.id);
  });

  it("ORG-AC-09: findDefault returns null when the organization has no default board", async () => {
    const a = await createOrgRow({ slug: "org-a" });
    expect(await tenant(asOrgId(a.id)).boards.findDefault()).toBeNull();
  });

  it("ORG-AC-09: tenant helpers run inside a caller's transaction", async () => {
    const a = await createOrgRow({ slug: "org-a" });
    await expect(
      db.transaction(async (tx) => {
        await tenant(asOrgId(a.id)).boards.insert(
          { name: "T", slug: "t", isDefault: false },
          tx,
        );
        tx.rollback();
      }),
    ).rejects.toThrow();
    expect(await tenant(asOrgId(a.id)).boards.list()).toEqual([]);
  });

  it("ORG-AC-09: profiles.pendingNames lists only this org's profiles whose name is pending, with the user's name", async () => {
    const a = await createOrgRow({ slug: "org-a" });
    const b = await createOrgRow({ slug: "org-b" });
    const pendingUser = await createUser({ name: "Pending Pat" });
    const publishedUser = await createUser({ name: "Published Pia" });
    const [pendingA] = await db
      .insert(endUserProfiles)
      .values([
        {
          organizationId: a.id,
          userId: pendingUser.id,
          nameModerationState: "pending",
        },
        {
          organizationId: a.id,
          userId: publishedUser.id,
          nameModerationState: "published",
        },
        {
          organizationId: b.id,
          userId: publishedUser.id,
          nameModerationState: "pending",
        },
      ])
      .returning();

    const rows = await tenant(asOrgId(a.id)).profiles.pendingNames();
    expect(rows).toEqual([
      {
        id: pendingA.id,
        name: "Pending Pat",
        updatedAt: pendingUser.updatedAt,
      },
    ]);
  });
});
