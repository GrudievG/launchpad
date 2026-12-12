import { count as sqlCount } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { invitation, member, organization } from "@/server/db/schema";
import { createOrgRow, createUser } from "../helpers/db";
import { clearOutbox, post, sessionFor, signIn } from "../helpers/auth";

async function count(table: PgTable): Promise<number> {
  const [row] = await db.select({ n: sqlCount() }).from(table);
  return row.n;
}

async function rowCounts() {
  return {
    organization: await count(organization),
    member: await count(member),
    invitation: await count(invitation),
  };
}

beforeEach(clearOutbox);

/** A signed-in owner of org "acme" plus a second user to target. */
async function setup() {
  const { cookies, user } = await signIn("owner@x.com");
  const org = await createOrgRow({ slug: "acme", ownerId: user.id });
  const other = await createUser({ email: "other@x.com" });
  return { cookies, user, org, other };
}

type Case = {
  path: string;
  name: string;
  body: (s: Awaited<ReturnType<typeof setup>>) => Record<string, unknown>;
};

const cases: Case[] = [
  {
    path: "create",
    name: "ORG-AC-06: plugin endpoint organization/create is blocked",
    body: () => ({ name: "Evil", slug: "evil" }),
  },
  {
    path: "update",
    name: "ORG-AC-07: plugin update endpoint (could change the slug) is blocked",
    body: ({ org }) => ({
      organizationId: org.id,
      data: { slug: "renamed", name: "Renamed" },
    }),
  },
  {
    path: "delete",
    name: "ORG-AC-06: plugin endpoint organization/delete is blocked",
    body: ({ org }) => ({ organizationId: org.id }),
  },
  {
    path: "invite-member",
    name: "ORG-AC-06: plugin endpoint organization/invite-member is blocked",
    body: ({ org }) => ({
      organizationId: org.id,
      email: "invitee@x.com",
      role: "member",
    }),
  },
  {
    path: "add-member",
    name: "ORG-AC-06: plugin endpoint organization/add-member is blocked",
    body: ({ org, other }) => ({
      organizationId: org.id,
      userId: other.id,
      role: "member",
    }),
  },
  {
    path: "remove-member",
    name: "ORG-AC-06: plugin endpoint organization/remove-member is blocked",
    body: ({ org, user }) => ({
      organizationId: org.id,
      memberIdOrEmail: user.email,
    }),
  },
  {
    path: "update-member-role",
    name: "ORG-AC-06: plugin endpoint organization/update-member-role is blocked",
    body: ({ org, user }) => ({
      organizationId: org.id,
      memberId: user.id,
      role: "member",
    }),
  },
  {
    path: "leave",
    name: "ORG-AC-06: plugin endpoint organization/leave is blocked",
    body: ({ org }) => ({ organizationId: org.id }),
  },
  {
    path: "accept-invitation",
    name: "ORG-AC-06: plugin endpoint organization/accept-invitation is blocked",
    body: () => ({ invitationId: "00000000-0000-7000-8000-000000000000" }),
  },
];

describe("organization plugin endpoints", () => {
  for (const c of cases) {
    it(c.name, async () => {
      const s = await setup();
      const before = await rowCounts();
      const r = await auth.handler(
        post(`/organization/${c.path}`, s.cookies, c.body(s)),
      );
      expect(r.status).toBe(404);
      expect(await rowCounts()).toEqual(before);
    });
  }

  it("ORG-AC-06: organization/set-active stays open for a member's org", async () => {
    const { cookies, org } = await setup();
    const r = await auth.handler(
      post("/organization/set-active", cookies, { organizationId: org.id }),
    );
    expect(r.status).toBe(200);
    const s = await sessionFor(cookies);
    expect(s?.session.activeOrganizationId).toBe(org.id);
  });
});
