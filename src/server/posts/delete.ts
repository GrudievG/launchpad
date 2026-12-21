import { boardTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ForbiddenError } from "@/server/errors";
import type { ActingUser } from "@/server/profiles/ensure";
import { lockVisiblePost } from "./access";
import { bannedFromChanging } from "./edit";

export const ONLY_AUTHOR_DELETES = "Only the author can delete this idea.";
export const TEAM_ONLY_REMOVES = "Only the team can remove this idea now.";

/**
 * POST-AC-09: the author hard-deletes their post when they are its only
 * voter (POST-EC-06) and nobody else commented, official replies included
 * (POST-EC-19, D9). One transaction: the check rows of the post and of the
 * author's own comments go first (no FK on moderation_checks, MOD-EC-13),
 * then the post, cascading votes, subscriptions and those comments. Held
 * posts can be deleted by their author.
 */
export async function deletePost(
  orgId: OrgId,
  user: ActingUser,
  publicId: string,
): Promise<{ tags: string[] }> {
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const { post, isAuthor } = await lockVisiblePost(
      tx,
      orgId,
      { publicId },
      user.id,
    );
    if (!isAuthor) throw new ForbiddenError(ONLY_AUTHOR_DELETES);

    const profile = await t.profiles.byUser(user.id, tx);
    if (profile?.bannedAt) {
      const org = await t.organization.get(tx);
      throw new ForbiddenError(bannedFromChanging(org?.name ?? ""));
    }

    if (
      (await t.votes.othersExist(post.id, user.id, tx)) ||
      (await t.comments.othersExist(post.id, user.id, tx))
    )
      throw new ForbiddenError(TEAM_ONLY_REMOVES);

    const ownComments = await t.comments.idsByAuthor(post.id, user.id, tx);
    await t.moderationChecks.deleteForTargets("post", [post.id], tx);
    await t.moderationChecks.deleteForTargets("comment", ownComments, tx);
    await t.posts.delete(post.id, tx);
    return { tags: [boardTag(orgId), postTag(post.id)] };
  });
}
