// Per-viewer facts for the public board (design §5.6, D2): read outside any
// cache, never mixed into cached results. Framework-free.
import { and, eq } from "drizzle-orm";
import { hasRole, type Role } from "@/server/auth/roles";
import { db } from "@/server/db/client";
import { member } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";

export type BoardViewer = {
  /** The viewer's role in this org (member table), or null for end users. */
  role: Role | null;
  /** Banned in this org (end_user_profiles.banned_at, OQ-29). */
  banned: boolean;
  /** Ids among the given posts the viewer voted on. */
  votedPostIds: string[];
};

export async function loadBoardViewerState(
  orgId: OrgId,
  userId: string,
  postIds: string[],
): Promise<BoardViewer> {
  const t = tenant(orgId);
  const [[m], profile, votedPostIds] = await Promise.all([
    db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, orgId), eq(member.userId, userId)))
      .limit(1),
    t.profiles.byUser(userId),
    t.votes.votedAmong(userId, postIds),
  ]);
  // Same rule as requireMember: an unknown role string grants nothing.
  const role = m && hasRole(m.role, "member") ? (m.role as Role) : null;
  return { role, banned: profile?.bannedAt != null, votedPostIds };
}
