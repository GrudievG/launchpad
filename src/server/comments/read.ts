import { and, asc, desc, eq, or, type SQL } from "drizzle-orm";
import { db } from "@/server/db/client";
import { comments, endUserProfiles, user } from "@/server/db/schema";
import { isUuid, type OrgId } from "@/server/db/tenant";
import type { Viewer } from "@/server/posts/read";
import { authorName } from "@/server/profiles/display-name";

export const DELETED_BODY = "[deleted]";

export type CommentView = {
  id: string;
  postId: string;
  authorId: string | null;
  authorName: string;
  /** "Deleted user" / "Anonymous user": the name stands for nobody. */
  authorPlaceholder: boolean;
  /** "[deleted]" for deleted comments (COMMENT-AC-05). */
  body: string;
  deleted: boolean;
  isOfficial: boolean;
  moderationState: "published" | "pending" | "hidden";
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Comments of a post (COMMENT-AC-01/03): official replies first, oldest
 * first; then the rest oldest → newest. Held comments only for their author
 * and for members (COMMENT-EC-01); `viewer` null = the public (cached) read.
 */
export async function listCommentsForPost(
  orgId: OrgId,
  postId: string,
  viewer: Viewer | null,
): Promise<CommentView[]> {
  if (!isUuid(postId)) return [];

  let visible: SQL | undefined = eq(comments.moderationState, "published");
  if (viewer?.isMember) visible = undefined;
  else if (viewer) visible = or(visible, eq(comments.authorId, viewer.userId));

  const rows = await db
    .select({
      c: comments,
      author: { name: user.name },
      nameState: endUserProfiles.nameModerationState,
    })
    .from(comments)
    .leftJoin(user, eq(user.id, comments.authorId))
    .leftJoin(
      endUserProfiles,
      and(
        eq(endUserProfiles.organizationId, comments.organizationId),
        eq(endUserProfiles.userId, comments.authorId),
      ),
    )
    .where(
      and(
        eq(comments.organizationId, orgId),
        eq(comments.postId, postId),
        visible,
      ),
    )
    .orderBy(
      desc(comments.isOfficial),
      asc(comments.createdAt),
      asc(comments.id),
    );

  return rows.map(({ c, author, nameState }) => {
    const name = authorName(
      author,
      nameState ? { nameModerationState: nameState } : null,
    );
    return {
      id: c.id,
      postId: c.postId,
      authorId: c.authorId,
      authorName: name.name,
      authorPlaceholder: name.placeholder,
      body: c.deletedAt ? DELETED_BODY : c.body,
      deleted: c.deletedAt !== null,
      isOfficial: c.isOfficial,
      moderationState: c.moderationState,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  });
}
