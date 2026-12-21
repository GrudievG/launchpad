// Reads behind definePublicAction (design §5.3 steps 1–3). Framework-free.
import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import {
  member,
  organization,
  user,
  type EndUserProfile,
  type Member,
  type Org,
  type Post,
} from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";

/** `user.created_at` (new-account link rule, MOD-AC-06); null if gone. */
export async function userCreatedAt(userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ createdAt: user.createdAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return row?.createdAt ?? null;
}

/**
 * The public board's org by slug (not membership: anyone signed in may act
 * on a public board), plus the viewer's membership and profile, both
 * optional. Membership always comes from the member table, never the client.
 */
export async function loadBoardViewer(
  orgSlug: string,
  userId: string,
): Promise<{
  org: Org;
  member: Member | null;
  profile: EndUserProfile | null;
} | null> {
  // No tenant helper: this lookup yields the org id the helpers need.
  const [org] = await db
    .select()
    .from(organization)
    .where(eq(organization.slug, orgSlug))
    .limit(1);
  if (!org) return null;
  const [m] = await db
    .select()
    .from(member)
    .where(and(eq(member.organizationId, org.id), eq(member.userId, userId)))
    .limit(1);
  const profile = await tenant(asOrgId(org.id)).profiles.byUser(userId);
  return { org, member: m ?? null, profile };
}

/**
 * The post an action targets, in this org: by public id, or the post of a
 * comment. Null when it doesn't exist here. Not locked: the domain
 * function locks it again and repeats the checks inside its transaction.
 */
export async function findTargetPost(
  org: Org,
  key: { publicId: string } | { commentId: string },
): Promise<Post | null> {
  const t = tenant(asOrgId(org.id));
  if ("publicId" in key) return t.posts.byPublicId(key.publicId);
  const comment = await t.comments.byId(key.commentId);
  return comment ? t.posts.byId(comment.postId) : null;
}
