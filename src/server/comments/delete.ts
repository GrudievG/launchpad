import { boardTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { tenant, type OrgId } from "@/server/db/tenant";
import type { ActingUser } from "@/server/profiles/ensure";
import { counted, lockChangeableComment } from "./access";

/**
 * COMMENT-AC-05: soft delete (`deleted_at`); the list shows "[deleted]".
 * Official replies: any member (COMMENT-AC-08). Deleting twice is a no-op
 * (COMMENT-EC-10). comment_count drops if the comment was counted.
 */
export async function deleteComment(
  orgId: OrgId,
  user: ActingUser,
  commentId: string,
  viewer: { isMember: boolean },
): Promise<{ changed: boolean; tags: string[] }> {
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const { comment, post } = await lockChangeableComment(
      tx,
      orgId,
      user.id,
      commentId,
      viewer,
    );
    const tags = [postTag(post.id), boardTag(orgId)];
    if (comment.deletedAt) return { changed: false, tags: [] };

    await t.comments.update(comment.id, { deletedAt: new Date() }, tx);
    if (counted(comment)) await t.posts.addComments(post.id, -1, tx);
    return { changed: true, tags };
  });
}
