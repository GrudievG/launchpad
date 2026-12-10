import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  member,
  organization,
  user,
  type Member,
  type Org,
} from "@/server/db/schema";
import { NotFoundError, UnauthorizedError } from "@/server/errors";
import { getSession } from "./auth";
import { hasRole, type Role } from "./roles";

export type SessionUser = { id: string; email: string; name: string };

/**
 * The signed-in user, or UnauthorizedError. The user row is re-read so a
 * session (or cookie cache entry) of a deleted user counts as signed out.
 */
export async function requireUser(headers: Headers): Promise<SessionUser> {
  const session = await getSession(headers);
  if (!session) throw new UnauthorizedError();
  const [row] = await db
    .select({ id: user.id, email: user.email, name: user.name })
    .from(user)
    .where(eq(user.id, session.user.id))
    .limit(1);
  if (!row) throw new UnauthorizedError();
  return row;
}

/**
 * Loads org + membership from the DB on every call (never from the session).
 * Unknown org, non-member and insufficient role are indistinguishable.
 */
export async function requireMember(
  userId: string,
  orgSlug: string,
  minRole: Role,
): Promise<{ org: Org; member: Member }> {
  // No tenant helpers here: this is the membership check that yields the
  // org id they need (organization/member are the tenant root).
  const [row] = await db
    .select({ org: organization, member })
    .from(organization)
    .innerJoin(
      member,
      and(
        eq(member.organizationId, organization.id),
        eq(member.userId, userId),
      ),
    )
    .where(eq(organization.slug, orgSlug))
    .limit(1);
  if (!row || !hasRole(row.member.role, minRole)) throw new NotFoundError();
  return row;
}

/** True when the user belongs to any demo organization. */
export async function isDemoUser(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.userId, userId), eq(organization.isDemo, true)))
    .limit(1);
  return row !== undefined;
}
