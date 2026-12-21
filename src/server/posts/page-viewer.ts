// Per-viewer facts for one post page (design §5.6, D2): read outside any
// cache, never mixed into cached results. Framework-free.
import { loadBoardViewerState, type BoardViewer } from "@/server/board/viewer";
import { listCommentsForPost, type CommentView } from "@/server/comments/read";
import { tenant, type OrgId } from "@/server/db/tenant";

export type PostPageViewer = Omit<BoardViewer, "votedPostIds"> & {
  voted: boolean;
  isAuthor: boolean;
  /** POST-AC-07/08: Open, no official reply, author not banned. */
  canEdit: boolean;
  /** POST-AC-09, POST-EC-06/19: sole voter, nobody else commented. */
  canDelete: boolean;
  /** Ids of the viewer's own comments (Edit / Delete). */
  ownCommentIds: string[];
  /**
   * Comments the public page leaves out that this viewer may see: their own
   * held comments, or every held comment for members (COMMENT-EC-01).
   */
  heldComments: CommentView[];
};

export async function loadPostPageViewer(
  orgId: OrgId,
  userId: string,
  postId: string,
): Promise<PostPageViewer> {
  const t = tenant(orgId);
  const [board, post] = await Promise.all([
    loadBoardViewerState(orgId, userId, [postId]),
    t.posts.byId(postId),
  ]);
  const isMember = board.role !== null;
  const comments = post
    ? await listCommentsForPost(orgId, post.id, { userId, isMember })
    : [];
  const isAuthor = post?.authorId != null && post.authorId === userId;

  let canEdit = false;
  let canDelete = false;
  if (post && isAuthor && !board.banned) {
    const hasOfficial = comments.some((c) => c.isOfficial && !c.deleted);
    canEdit = post.status === "open" && !hasOfficial;
    const [otherVotes, otherComments] = await Promise.all([
      t.votes.othersExist(post.id, userId),
      t.comments.othersExist(post.id, userId),
    ]);
    canDelete = !otherVotes && !otherComments;
  }

  return {
    role: board.role,
    banned: board.banned,
    voted: board.votedPostIds.includes(postId),
    isAuthor,
    canEdit,
    canDelete,
    ownCommentIds: comments
      .filter((c) => c.authorId === userId)
      .map((c) => c.id),
    heldComments: comments.filter((c) => c.moderationState !== "published"),
  };
}
