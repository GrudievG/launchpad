import type { ReactNode } from "react";
import { Avatar, StatusBadge } from "@/components/primitives";
import type { PageComment } from "@/server/posts/public-page";
import { CommentDate, avatarName } from "./comment-meta";

/**
 * An official reply (COMMENT-AC-03, UI spec "Post page"): pinned above the
 * other comments as a `subtle` card with an inverse avatar and the
 * "Official" badge.
 */
export function OfficialReply({
  comment,
  children,
}: {
  comment: PageComment;
  /** The rendered body, with Edit / Delete for members. */
  children: ReactNode;
}) {
  return (
    <article className="bg-subtle flex gap-3 rounded-xl border p-4 sm:p-5">
      <Avatar name={avatarName(comment.authorName)} tone="inverse" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{comment.authorName}</span>
          <StatusBadge status="official" />
          <span className="text-muted-foreground">
            <CommentDate date={comment.createdAt} />
          </span>
        </div>
        {children}
      </div>
    </article>
  );
}
