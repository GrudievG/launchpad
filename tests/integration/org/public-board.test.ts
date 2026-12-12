import { beforeEach, describe, expect, it } from "vitest";
import type { User } from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";
import { createOrganization } from "@/server/org/create";
import { getPublicBoard, getPublicPost } from "@/server/org/queries";
import { createOrgRow, createUser } from "../helpers/db";

let u: User;
beforeEach(async () => {
  u = await createUser();
});

describe("getPublicBoard", () => {
  it("ORG-AC-04: the public board of an org is its default board", async () => {
    const { org } = await createOrganization(u.id, {
      name: "Acme",
      slug: "acme",
    });
    const result = await getPublicBoard("acme");
    expect(result).toMatchObject({
      org: { name: "Acme", slug: "acme" },
      board: { isDefault: true, organizationId: org.id, name: "Feedback" },
    });
  });

  it("ORG-AC-04: another org's board is never returned", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    const { org: globex } = await createOrganization(u.id, {
      name: "Globex",
      slug: "globex",
    });
    const { board } = await getPublicBoard("globex");
    expect(board.organizationId).toBe(globex.id);
  });

  it("ORG-EC-05: unknown slug → not found", async () => {
    await expect(getPublicBoard("nope")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("ORG-EC-05: an org without a default board is not found, like an unknown slug", async () => {
    const org = await createOrgRow({ slug: "bare" });
    await tenant(asOrgId(org.id)).boards.insert({
      name: "Other",
      slug: "other",
      isDefault: false,
    });
    await expect(getPublicBoard("bare")).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("getPublicPost", () => {
  it("ORG-EC-06: a post route under a valid org returns not found (no cross-org lookup exists yet)", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    // The org itself resolves, so the not-found comes from the post lookup.
    await expect(getPublicBoard("acme")).resolves.toBeDefined();
    await expect(getPublicPost("acme", "abcdefghij")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("ORG-EC-05: a post route under an unknown org is not found", async () => {
    await expect(getPublicPost("nope", "abcdefghij")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});
