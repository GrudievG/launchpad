import { asc, eq } from "drizzle-orm";
import { slugFormatError } from "@/lib/suggest-slug";
import { hasRole, type Role } from "@/server/auth/roles";
import { db } from "@/server/db/client";
import { member, organization, type Board } from "@/server/db/schema";
import { asOrgId, tenant, type OrgId } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";

export type MyOrg = { id: string; name: string; slug: string; role: Role };

/**
 * The orgs the user is a member of, read from `member` (ORG-AC-05), ordered
 * by name. Never goes through the organization plugin's list endpoints.
 */
export async function listMyOrgs(userId: string): Promise<MyOrg[]> {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      role: member.role,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(organization.name), asc(organization.slug));
  // Same rule as requireMember: an unknown role string grants nothing, so
  // such an org is not offered (switching to it would be not_found anyway).
  return rows
    .filter((r) => hasRole(r.role, "member"))
    .map((r) => ({ ...r, role: r.role as Role }));
}

/**
 * Where `/admin` lands: the session's active org if the user is still a
 * member, else their first org by name, else null (empty state). An active
 * org the user left or that was deleted is ignored (ORG-EC-09).
 */
export async function resolveAdminLanding(
  userId: string,
  activeOrgId: string | null,
): Promise<string | null> {
  const orgs = await listMyOrgs(userId);
  const active = activeOrgId
    ? orgs.find((o) => o.id === activeOrgId)
    : undefined;
  return (active ?? orgs[0])?.slug ?? null;
}

/**
 * ORG-AC-10: changes the name only. The slug is immutable (ORG-AC-07).
 * `name` must already be trimmed and 1–80 chars (renameOrgCore's schema);
 * the caller has checked the Admin/Owner role.
 */
export async function renameOrganization(
  orgId: OrgId,
  name: string,
): Promise<void> {
  await db.update(organization).set({ name }).where(eq(organization.id, orgId));
}

export type PublicBoard = { org: { name: string; slug: string }; board: Board };

/**
 * ORG-AC-04: the board shown at `/<orgSlug>` is the org's default board.
 * Unknown slug and an org without a default board both throw the same
 * NotFoundError (ORG-EC-05), so the two cases are indistinguishable.
 */
export async function getPublicBoard(orgSlug: string): Promise<PublicBoard> {
  // A malformed slug (`robots.txt`, `wp-login.php`) can't be an org: skip the DB.
  if (slugFormatError(orgSlug)) throw new NotFoundError();
  const [org] = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    })
    .from(organization)
    .where(eq(organization.slug, orgSlug))
    .limit(1);
  if (!org) throw new NotFoundError();
  const board = await tenant(asOrgId(org.id)).boards.findDefault();
  if (!board) throw new NotFoundError();
  return { org: { name: org.name, slug: org.slug }, board };
}

/**
 * The post at `/<orgSlug>/p/<publicId>`. M1.1 has no posts, so every id is
 * NotFoundError once the org resolves (ORG-EC-06). M1.2 looks the post up
 * scoped to this org, so another org's post stays a 404, never a redirect.
 */
export async function getPublicPost(
  orgSlug: string,
  publicId: string,
): Promise<never> {
  await getPublicBoard(orgSlug);
  void publicId;
  throw new NotFoundError();
}
