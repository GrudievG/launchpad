"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, startTransition, useOptimistic, useState } from "react";
import { setVoteAction } from "@/actions/votes";
import {
  Icon,
  StatusBadge,
  VoteButton,
  statusLabel,
  toast,
  type BadgeStatus,
} from "@/components/primitives";
import { signInHref } from "@/lib/return-to";
import type { BoardRow } from "@/server/posts/board";
import { useViewer } from "./ViewerContext";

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

// Spec copy (UI spec "Vote button", VOTE spec UI states).
const VOTING_CLOSED = "Voting is closed for this idea";
const BANNED = "You can't vote on this board";
const CLOSED_STATUSES = new Set(["closed", "shipped", "merged"]);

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
      <Suspense
        fallback={
          <VoteButton
            size="md"
            title={row.title}
            count={row.voteCount}
            voted={false}
            onToggle={() => {}}
          />
        }
      >
        <RowVote slug={slug} row={row} voted={voted} />
      </Suspense>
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

type VoteState = { voted: boolean; count: number };

/** Sign-in that returns to this exact view, ?sort and ?status included. */
const loginHref = () =>
  signInHref(window.location.pathname, window.location.search);

/**
 * VOTE-AC-01/02/03/10: optimistic toggle through setVoteAction. A success
 * re-renders the page with fresh props (updateTag); a failure rolls back to
 * the last server state with a toast and the shake.
 */
function RowVote({
  slug,
  row,
  voted: votedProp,
}: {
  slug: string;
  row: PostRowData;
  voted?: boolean;
}) {
  const viewer = useViewer();
  const router = useRouter();
  const fromProps: VoteState = {
    voted: votedProp ?? viewer.votedPostIds.has(row.id),
    count: row.voteCount,
  };
  // The last action result, valid only while the props it followed are
  // unchanged (Load more rows get no fresh props after an action).
  const [result, setResult] = useState<{
    after: string;
    state: VoteState;
  } | null>(null);
  const propsKey = `${fromProps.voted}:${fromProps.count}`;
  const server = result && result.after === propsKey ? result.state : fromProps;
  const [shown, setShown] = useOptimistic(server);
  const [error, setError] = useState(false);

  const closed = CLOSED_STATUSES.has(row.status);
  const disabledReason = closed
    ? VOTING_CLOSED
    : viewer.banned
      ? BANNED
      : undefined;

  function toggle() {
    if (!viewer.signedIn) {
      // VOTE-AC-10: nothing is stored; the user clicks again after sign-in.
      router.push(loginHref());
      return;
    }
    setError(false);
    const next = !shown.voted;
    startTransition(async () => {
      setShown({ voted: next, count: shown.count + (next ? 1 : -1) });
      let r: Awaited<ReturnType<typeof setVoteAction>> | null = null;
      try {
        r = await setVoteAction({
          orgSlug: slug,
          publicId: row.publicId,
          voted: next,
        });
      } catch {
        r = null;
      }
      if (r?.ok) {
        const state = { voted: r.data.voted, count: r.data.voteCount };
        startTransition(() => setResult({ after: propsKey, state }));
        return;
      }
      const failure = r?.ok === false ? r.error : null;
      if (failure?.code === "unauthorized") {
        // The session ended in another tab: same as a signed-out click.
        router.push(loginHref());
        return;
      }
      setError(true);
      showVoteError(failure);
      // The row shows the new status (and the lock) after a refresh.
      if (failure?.details?.status) router.refresh();
    });
  }

  return (
    <VoteButton
      size="md"
      title={row.title}
      count={shown.count}
      voted={shown.voted}
      locked={closed}
      disabledReason={disabledReason}
      error={error}
      onToggle={toggle}
    />
  );
}

/** VOTE-AC-03, VOTE-EC-06/09: the toast for a failed vote. */
function showVoteError(
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
  } | null,
) {
  if (error?.code === "rate_limited") {
    toast.error("Too many votes, slow down");
    return;
  }
  const status = error?.details?.status;
  if (error?.code === "forbidden" && status) {
    toast.error(
      VOTING_CLOSED,
      `Its status just changed to ${statusLabel(status as BadgeStatus)}.`,
    );
    return;
  }
  if (error?.code === "forbidden") {
    // Banned, or a post that is awaiting approval: the server's own copy.
    toast.error(error.message);
    return;
  }
  toast.error("Couldn't save your vote", "We put it back as it was.");
}
