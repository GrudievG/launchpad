// Shared post checks for the post, vote and comment domains (design §5.3
// steps 3–5, repeated here as defence in depth).
import type { Db } from "@/server/db/client";
import type { Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";

export const isHeld = (p: { moderationState: string }): boolean =>
  p.moderationState !== "published";

/**
 * Locks the post (`for update`) and applies the held-post rule: a pending or
 * hidden post is `NotFoundError` for anyone but its author and workspace
 * members (POST-EC-04, VOTE-EC-07, COMMENT-EC-05). Another org's id is
 * `NotFoundError` too (POST-EC-10).
 *
 * `isMember` is resolved from the member table unless the caller passes it.
 */
export async function lockVisiblePost(
  tx: Db,
  orgId: OrgId,
  key: { id: string } | { publicId: string },
  userId: string,
  isMember?: boolean,
): Promise<{ post: Post; isMember: boolean; isAuthor: boolean }> {
  const t = tenant(orgId);
  const post = await t.posts.lockForUpdate(key, tx);
  if (!post) throw new NotFoundError();
  const isAuthor = post.authorId !== null && post.authorId === userId;
  const member = isMember ?? (await t.members.has(userId, tx));
  if (isHeld(post) && !isAuthor && !member) throw new NotFoundError();
  return { post, isMember: member, isAuthor };
}

/** Next content version: strictly after `prev`, so a fast re-edit differs. */
export function nextUpdatedAt(prev: Date): Date {
  return new Date(Math.max(Date.now(), prev.getTime() + 1));
}

/** Content version passed to moderation and stored on check rows. */
export const contentVersion = (updatedAt: Date): string =>
  String(updatedAt.getTime());
