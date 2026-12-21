// The public data of a post page (POST-AC-06, COMMENT-AC-01/03): only
// published content and public fields, so it may enter a shared cache.
// No user ids leave this module. Framework-free.
import { listCommentsForPost, type CommentView } from "@/server/comments/read";
import type { Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { getPublishedPost, type PostView } from "./read";

export type PageComment = {
  id: string;
  authorName: string;
  /** "Deleted user" / "Anonymous user": no initials (MOD-AC-12). */
  authorPlaceholder: boolean;
  /** "[deleted]" for deleted comments (COMMENT-AC-05). */
  body: string;
  deleted: boolean;
  isOfficial: boolean;
  moderationState: CommentView["moderationState"];
  createdAt: Date;
};

export type PagePost = {
  id: string;
  publicId: string;
  title: string;
  body: string;
  status: Post["status"];
  moderationState: Post["moderationState"];
  voteCount: number;
  commentCount: number;
  authorName: string;
  createdAt: Date;
  /** Official replies first, then oldest → newest (published only here). */
  comments: PageComment[];
};

export type PublicPostPage =
  | { kind: "post"; post: PagePost }
  /** POST-EC-12: a merged post only points at its target. */
  | { kind: "merged"; id: string; targetPublicId: string };

export const toPageComment = (c: CommentView): PageComment => ({
  id: c.id,
  authorName: c.authorName,
  authorPlaceholder: c.authorPlaceholder,
  body: c.body,
  deleted: c.deleted,
  isOfficial: c.isOfficial,
  moderationState: c.moderationState,
  createdAt: c.createdAt,
});

export function toPagePost(view: PostView, comments: CommentView[]): PagePost {
  const { post } = view;
  return {
    id: post.id,
    publicId: post.publicId,
    title: post.title,
    body: post.body,
    status: post.status,
    moderationState: post.moderationState,
    voteCount: post.voteCount,
    commentCount: post.commentCount,
    authorName: view.authorName,
    createdAt: post.createdAt,
    comments: comments.map(toPageComment),
  };
}

/** The published post at `publicId` with its published comments, or null. */
export async function getPublicPostPage(
  orgId: OrgId,
  publicId: string,
): Promise<PublicPostPage | null> {
  const view = await getPublishedPost(orgId, publicId);
  if (!view) return null;
  if (view.post.mergedIntoId) {
    const target = await tenant(orgId).posts.byId(view.post.mergedIntoId);
    if (target)
      return {
        kind: "merged",
        id: view.post.id,
        targetPublicId: target.publicId,
      };
  }
  const comments = await listCommentsForPost(orgId, view.post.id, null);
  return { kind: "post", post: toPagePost(view, comments) };
}
