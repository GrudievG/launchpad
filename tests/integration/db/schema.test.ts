import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { member } from "@/server/db/schema";
import { createOrgRow, createUser } from "../helpers/db";

describe("database schema", () => {
  it("ORG-AC-03: a new organization row defaults to moderation auto, empty blocklist, not demo", async () => {
    const o = await createOrgRow({ slug: "acme" });
    expect(o).toMatchObject({
      moderationMode: "auto",
      wordBlocklist: [],
      isDemo: false,
    });
  });

  it("ORG-EC-04: organization slug is unique at the database level", async () => {
    await createOrgRow({ slug: "acme" });
    await expect(createOrgRow({ slug: "acme" })).rejects.toMatchObject({
      cause: { code: "23505" },
    });
  });

  it("member is unique per (organization, user)", async () => {
    const u = await createUser();
    const o = await createOrgRow({ slug: "acme", ownerId: u.id });
    await expect(
      db
        .insert(member)
        .values({ organizationId: o.id, userId: u.id, role: "member" }),
    ).rejects.toMatchObject({ cause: { code: "23505" } });
  });
});
