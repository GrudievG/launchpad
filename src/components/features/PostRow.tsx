"use client";

import Link from "next/link";
import { Icon, StatusBadge } from "@/components/primitives";
import type { BoardRow } from "@/server/posts/board";
import { VoteControl } from "./VoteControl";

export type PostRowData = Pick<
  BoardRow,
  | "id"
  | "publicId"
  | "title"
  | "excerpt"
  | "status"
  | "voteCount"
  | "commentCount"
>;

/**
 * One board row (UI spec "Board"): vote button 48×56, title link, body
 * excerpt clamped to 2 lines, status badge + comment count.
 */
export function PostRow({
  slug,
  row,
  voted,
}: {
  slug: string;
  row: PostRowData;
  /** Voted flag from Load more; first-page rows read the viewer. */
  voted?: boolean;
}) {
  const href = `/${slug}/p/${row.publicId}`;
  return (
    <li className="flex gap-4 border-t py-4">
      <VoteControl slug={slug} post={row} size="md" voted={voted} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="text-[15px] leading-6 font-semibold">
          <Link href={href} className="hover:text-link">
            {row.title}
          </Link>
        </h2>
        {row.excerpt ? (
          <p className="text-muted-foreground line-clamp-2 text-[15px] leading-6 break-words">
            {row.excerpt}
          </p>
        ) : null}
        <div className="text-muted-foreground mt-1 flex items-center gap-3 text-sm">
          <StatusBadge status={row.status} />
          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
            <Icon name="message" size={14} />
            <span className="sr-only">Comments:</span>
            {row.commentCount}
          </span>
        </div>
      </div>
    </li>
  );
}
