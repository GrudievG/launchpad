// Shared comment checks (design §5.3 steps 3–5 as defence in depth).
import { z } from "zod";
import { text } from "@/lib/text";
import type { Db } from "@/server/db/client";
import type { Comment, Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { isHeld, lockVisiblePost } from "@/server/posts/access";

// COMMENT-AC-07 (OQ-36): non-empty after cleanText, max 2,000.
export const commentBody = text(1, 2000, {
  min: "Write a comment first.",
  max: "Shorten the comment to 2,000 characters.",
});
export const commentInput = z.object({ body: commentBody });

export const COMMENTS_OPEN_LATER = "Comments open once the post is approved.";
export const COMMENTS_CLOSED = "Comments are closed for this idea.";
export const BANNED_FROM_COMMENTING = "You can't comment on this board.";
export const TEAM_ONLY_OFFICIAL = "Only the team can post official replies.";
export const ONLY_AUTHOR_CHANGES = "Only the author can change this comment.";
export const COMMENT_DELETED = "This comment was deleted.";

/**
 * Locks the post (`for update`) and rejects writes on posts nobody may
 * comment on: held (NotFound for strangers, COMMENT-EC-05) and merged
 * (COMMENT-EC-03). Closed and shipped stay open (COMMENT-EC-04).
 */
export async function lockCommentablePost(
  tx: Db,
  orgId: OrgId,
  key: { id: string } | { publicId: string },
  userId: string,
  isMember: boolean,
): Promise<Post> {
  const { post } = await lockVisiblePost(tx, orgId, key, userId, isMember);
  if (isHeld(post)) throw new ForbiddenError(COMMENTS_OPEN_LATER);
  if (post.status === "merged") throw new ForbiddenError(COMMENTS_CLOSED);
  return post;
}

export async function assertNotBanned(
  tx: Db,
  orgId: OrgId,
  userId: string,
): Promise<void> {
  const profile = await tenant(orgId).profiles.byUser(userId, tx);
  if (profile?.bannedAt) throw new ForbiddenError(BANNED_FROM_COMMENTING);
}

/**
 * For edit and delete: locks post then comment (the same order as create,
 * so no deadlocks), and checks who may change it. Own comments: the author
 * (COMMENT-AC-04/05; none once the account is deleted, COMMENT-EC-09).
 * Official replies: any member (COMMENT-AC-08).
 */
export async function lockChangeableComment(
  tx: Db,
  orgId: OrgId,
  userId: string,
  commentId: string,
  viewer: { isMember: boolean },
): Promise<{ comment: Comment; post: Post }> {
  const t = tenant(orgId);
  const found = await t.comments.byId(commentId, tx);
  if (!found) throw new NotFoundError();

  const post = await lockCommentablePost(
    tx,
    orgId,
    { id: found.postId },
    userId,
    viewer.isMember,
  );
  const comment = await t.comments.lockForUpdate(commentId, tx);
  if (!comment) throw new NotFoundError();

  const isAuthor = comment.authorId !== null && comment.authorId === userId;
  if (isHeld(comment) && !isAuthor && !viewer.isMember)
    throw new NotFoundError();

  await assertNotBanned(tx, orgId, userId);

  const allowed = comment.isOfficial ? viewer.isMember : isAuthor;
  if (!allowed)
    throw new ForbiddenError(
      comment.isOfficial ? TEAM_ONLY_OFFICIAL : ONLY_AUTHOR_CHANGES,
    );
  return { comment, post };
}

/** comment_count counts published, non-deleted comments (OQ-40). */
export const counted = (c: {
  moderationState: string;
  deletedAt: Date | null;
}): boolean => c.moderationState === "published" && c.deletedAt === null;
