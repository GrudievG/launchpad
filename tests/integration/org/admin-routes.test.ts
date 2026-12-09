import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { member } from "@/server/db/schema";
import { adminRouteAccess } from "@/server/auth/route-access";
import { createOrganization } from "@/server/org/create";
import { proxy } from "@/proxy";
import { BASE_URL, headersWith, signIn } from "../helpers/auth";
import { createUser } from "../helpers/db";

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

async function acmeOwnedBySomeoneElse() {
  const owner = await createUser();
  const { org } = await createOrganization(owner.id, {
    name: "Acme",
    slug: "acme",
  });
  return org;
}

describe("adminRouteAccess", () => {
  it("ORG-EC-05: admin URL of an unknown org responds 404", async () => {
    const { cookies } = await signIn("a@x.com");
    expect(await adminRouteAccess(headersWith(cookies), "nope")).toBe(
      "not_found",
    );
  });

  it("ORG-EC-07: a signed-in non-member gets the same 404 as an unknown org", async () => {
    const { cookies } = await signIn("a@x.com");
    await acmeOwnedBySomeoneElse();
    expect(await adminRouteAccess(headersWith(cookies), "acme")).toBe(
      "not_found",
    );
  });

  it("AUTH-AC-09: a signed-out visitor of an admin URL is signed_out", async () => {
    await acmeOwnedBySomeoneElse();
    expect(await adminRouteAccess(headersWith(), "acme")).toBe("signed_out");
  });

  it("ORG-AC-06: a member gets ok", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const org = await acmeOwnedBySomeoneElse();
    await db
      .insert(member)
      .values({ organizationId: org.id, userId: user.id, role: "member" });
    expect(await adminRouteAccess(headersWith(cookies), "acme")).toBe("ok");
  });
});

describe("proxy on /admin/<orgSlug>", () => {
  it("ORG-EC-05: admin URL of an unknown org responds 404", async () => {
    const { cookies } = await signIn("a@x.com");
    const res = await proxy(get("/admin/nope/settings", cookies));
    // Rewritten to the built-in not-found route, which Next serves with 404.
    expect(res.headers.get("x-middleware-rewrite")).toBe(
      `${BASE_URL}/_not-found`,
    );
    expect(res.headers.get("x-middleware-next")).toBeNull();
  });

  it("ORG-EC-07: a signed-in non-member gets the same 404 as an unknown org", async () => {
    const { cookies } = await signIn("a@x.com");
    await acmeOwnedBySomeoneElse();
    const nonMember = await shape(await proxy(get("/admin/acme", cookies)));
    const unknown = await shape(await proxy(get("/admin/nope", cookies)));
    expect(nonMember).toEqual(unknown);
    expect(nonMember.headers).toContainEqual([
      "x-middleware-rewrite",
      `${BASE_URL}/_not-found`,
    ]);
  });

  it("AUTH-AC-09: signed out → 307 to /login with an encoded returnTo", async () => {
    await acmeOwnedBySomeoneElse();
    const root = await proxy(get("/admin/acme"));
    expect(root.status).toBe(307);
    expect(root.headers.get("location")).toBe(
      `${BASE_URL}/login?returnTo=%2Fadmin%2Facme`,
    );
    const nested = await proxy(get("/admin/acme/settings"));
    expect(nested.headers.get("location")).toBe(
      `${BASE_URL}/login?returnTo=%2Fadmin%2Facme%2Fsettings`,
    );
  });

  it("ORG-AC-06: a member passes through", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const org = await acmeOwnedBySomeoneElse();
    await db
      .insert(member)
      .values({ organizationId: org.id, userId: user.id, role: "member" });
    const res = await proxy(get("/admin/acme/settings", cookies));
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("ORG-EC-07: Server Action POSTs are left to defineAction", async () => {
    const { cookies } = await signIn("a@x.com");
    const res = await proxy(get("/admin/nope/settings", cookies, "POST"));
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });
});
