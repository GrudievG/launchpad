"use client";

import { useRouter } from "next/navigation";
import { Suspense, startTransition, useOptimistic, useState } from "react";
import { setVoteAction } from "@/actions/votes";
import {
  VoteButton,
  statusLabel,
  toast,
  type BadgeStatus,
} from "@/components/primitives";
import { signInHref } from "@/lib/return-to";
import type { PostStatus } from "@/server/posts/board";
import { useViewer } from "./ViewerContext";

// Spec copy (UI spec "Vote button", VOTE spec UI states).
const VOTING_CLOSED = "Voting is closed for this idea";
const BANNED = "You can't vote on this board";
const AWAITING = "Voting opens once approved";
const CLOSED_STATUSES = new Set(["closed", "shipped", "merged"]);

export type VotePost = {
  id: string;
  publicId: string;
  title: string;
  status: PostStatus;
  voteCount: number;
};

type Props = {
  slug: string;
  post: VotePost;
  size: "md" | "lg";
  /** Voted flag from Load more; otherwise read from the viewer. */
  voted?: boolean;
  /** A held post: disabled for everyone, the author included (VOTE-EC-07). */
  held?: boolean;
};

/**
 * The vote button of a board row or the post page. Waits for the viewer;
 * until then it shows the count, disabled and aria-busy, so it never looks
 * ready while a click would do nothing (design D2).
 */
export function VoteControl(props: Props) {
  const { post, size } = props;
  return (
    <Suspense
      fallback={
        <VoteButton
          size={size}
          title={post.title}
          count={post.voteCount}
          voted={false}
          busy
          onToggle={() => {}}
        />
      }
    >
      <ViewerVote {...props} />
    </Suspense>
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
function ViewerVote({ slug, post, size, voted: votedProp, held }: Props) {
  const viewer = useViewer();
  const router = useRouter();
  const fromProps: VoteState = {
    voted: votedProp ?? viewer.votedPostIds.has(post.id),
    count: post.voteCount,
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

  const closed = CLOSED_STATUSES.has(post.status);
  const disabledReason = held
    ? AWAITING
    : closed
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
          publicId: post.publicId,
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
      size={size}
      title={post.title}
      count={shown.count}
      voted={shown.voted}
      locked={closed && !held}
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
