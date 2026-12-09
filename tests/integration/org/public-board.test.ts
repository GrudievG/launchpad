import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { publicRouteAccess } from "@/server/auth/route-access";
import type { User } from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";
import { createOrganization } from "@/server/org/create";
import { getPublicBoard, getPublicPost } from "@/server/org/queries";
import { proxy } from "@/proxy";
import { BASE_URL, headersWith, signIn } from "../helpers/auth";
import { createOrgRow, createUser } from "../helpers/db";

const NOT_FOUND_REWRITE = `${BASE_URL}/_not-found`;

function get(path: string, cookies = "", method = "GET"): NextRequest {
  return new NextRequest(`${BASE_URL}${path}`, {
    method,
    headers: headersWith(cookies),
  });
}

/** Status plus every header, so two responses can be compared whole. */
async function shape(res: Response) {
  return {
    status: res.status,
    headers: [...res.headers.entries()].sort(),
    body: await res.text(),
  };
}

function expectNotFoundRewrite(res: Response) {
  expect(res.headers.get("x-middleware-rewrite")).toBe(NOT_FOUND_REWRITE);
  expect(res.headers.get("x-middleware-next")).toBeNull();
}

function expectPassThrough(res: Response) {
  expect(res.headers.get("x-middleware-next")).toBe("1");
  expect(res.headers.get("x-middleware-rewrite")).toBeNull();
}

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

describe("publicRouteAccess", () => {
  it("ORG-AC-04: a known org with a default board is ok", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expect(await publicRouteAccess("acme")).toBe("ok");
  });

  it("ORG-EC-05: unknown, uppercase or malformed slugs are not_found", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    for (const slug of ["nope", "ACME", "Acme", "a", "acme-", "ac me", ""])
      expect(await publicRouteAccess(slug), slug).toBe("not_found");
  });

  it("ORG-EC-06: every post id under a valid org is not_found in M1.1", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expect(await publicRouteAccess("acme", "abcdefghij")).toBe("not_found");
  });
});

describe("proxy on /<orgSlug>", () => {
  it("ORG-AC-04: a known org's board passes through", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expectPassThrough(await proxy(get("/acme")));
    expectPassThrough(await proxy(get("/acme", "", "HEAD")));
  });

  it("ORG-AC-04: the board is public — a signed-in visitor passes through too", async () => {
    const { cookies } = await signIn("a@x.com");
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expectPassThrough(await proxy(get("/acme", cookies)));
  });

  it("ORG-EC-05: an unknown slug responds 404", async () => {
    expectNotFoundRewrite(await proxy(get("/nope")));
    expectNotFoundRewrite(await proxy(get("/nope", "", "HEAD")));
  });

  it("ORG-EC-05: uppercase or invalid slugs respond 404", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expectNotFoundRewrite(await proxy(get("/ACME")));
    expectNotFoundRewrite(await proxy(get("/a")));
    expectNotFoundRewrite(await proxy(get("/acme--x")));
    expectNotFoundRewrite(await proxy(get("/%E0%A4%A")));
  });

  it("ORG-EC-05: an org without a default board looks exactly like an unknown slug", async () => {
    await createOrgRow({ slug: "bare" });
    const bare = await shape(await proxy(get("/bare")));
    const unknown = await shape(await proxy(get("/nope")));
    expect(bare).toEqual(unknown);
    expect(bare.headers).toContainEqual([
      "x-middleware-rewrite",
      NOT_FOUND_REWRITE,
    ]);
  });

  it("ORG-EC-06: /<slug>/p/<id> under a valid org responds 404 like an unknown org", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    const post = await shape(await proxy(get("/acme/p/abcdefghij")));
    const unknownOrg = await shape(await proxy(get("/nope/p/abcdefghij")));
    expect(post).toEqual(unknownOrg);
    expect(post.headers).toContainEqual([
      "x-middleware-rewrite",
      NOT_FOUND_REWRITE,
    ]);
    // Never a redirect to another org.
    expect(post.status).not.toBe(307);
    expect(post.headers.find(([k]) => k === "location")).toBeUndefined();
  });

  it("ORG-EC-06: a post id with a file extension under a valid org is still 404", async () => {
    await createOrganization(u.id, { name: "Acme", slug: "acme" });
    expectNotFoundRewrite(await proxy(get("/acme/p/abc.png")));
  });

  it("ORG-EC-01: reserved and static first segments pass through untouched", async () => {
    for (const path of [
      "/",
      "/admin",
      "/login",
      "/orgs",
      "/api",
      "/demo",
      "/pricing",
      "/_next",
      "/_not-found",
      "/favicon.ico",
      "/robots.txt",
      "/login/p/abcdefghij",
    ])
      expectPassThrough(await proxy(get(path)));
  });

  it("ORG-AC-04: non-GET requests are left to the page (Server Actions)", async () => {
    expectPassThrough(await proxy(get("/nope", "", "POST")));
  });

  it("ORG-EC-05: admin routes keep their behaviour", async () => {
    const { cookies } = await signIn("a@x.com");
    expectNotFoundRewrite(await proxy(get("/admin/nope", cookies)));
    expect((await proxy(get("/admin/nope"))).status).toBe(307);
  });
});

describe("proxy matcher", () => {
  it("ORG-EC-05: matches the public board and post routes", async () => {
    const { config } = await import("@/proxy");
    expect(config.matcher).toEqual(
      expect.arrayContaining(["/:orgSlug", "/:orgSlug/p/:publicId"]),
    );
  });
});
