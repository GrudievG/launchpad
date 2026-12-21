"use client";

import { useId, useState } from "react";
import { Icon } from "./Icon";
import { Tooltip } from "./Tooltip";

export type VoteButtonProps = {
  title: string;
  count: number;
  voted: boolean;
  /** md = 48×56 (lists), lg = 56×64 (post page). */
  size: "md" | "lg";
  /** Set when voting is unavailable; shown in a tooltip and announced. */
  disabledReason?: string;
  /** Closed states (Closed / Shipped / merged) show a lock instead of the arrow. */
  locked?: boolean;
  /**
   * Adds the `is-error` shake after a failed vote (the caller reverts).
   * Level-triggered: the shake plays when the class is added, so the caller
   * must set `error` back to false (e.g. on the next click) before setting it
   * true again; true → true does not replay it.
   */
  error?: boolean;
  onToggle: () => void;
  /**
   * Not ready yet (the viewer is still loading): disabled look, aria-busy,
   * no tooltip reason and no click handler, so a click is never silently
   * swallowed by a control that looks ready.
   */
  busy?: boolean;
  /** Pins a visual state for the /design showcase only. */
  forceState?: "hover" | "focus";
};

/** "Upvote {title}, {n} votes" (VOTE-AC-09); singular "1 vote". */
export function voteLabel(title: string, count: number): string {
  return `Upvote ${title}, ${count} ${count === 1 ? "vote" : "votes"}`;
}

const sizeClass = {
  md: "h-14 w-12 gap-0.5 text-sm",
  lg: "h-16 w-14 gap-1 text-[15px]",
};

/**
 * Signature vote control (DESIGN.md §6). Motion: the fill layer rises
 * (dur-slow, standard ease), the arrow springs (ease-spring), the count rolls
 * in an 18px mask. Reduced motion makes all of it instant; the state stays.
 */
export function VoteButton({
  title,
  count,
  voted,
  size,
  disabledReason,
  locked = false,
  error = false,
  onToggle,
  busy = false,
  forceState,
}: VoteButtonProps) {
  const reasonId = useId();
  const hasReason = disabledReason !== undefined;
  const disabled = hasReason || busy;
  // The user's own vote on a now-closed post stays visible, dimmed
  // (VOTE-EC-04: existing votes stay and keep counting).
  const votedDisabled = voted && disabled;
  const filled = voted && !disabled;

  const button = (
    <button
      type="button"
      aria-pressed={voted}
      aria-label={voteLabel(title, count)}
      aria-disabled={disabled || undefined}
      aria-busy={busy || undefined}
      aria-describedby={hasReason ? reasonId : undefined}
      data-force={forceState}
      data-voted={voted || undefined}
      onClick={disabled ? undefined : onToggle}
      className={[
        "group/vote relative isolate inline-flex shrink-0 flex-col items-center justify-center overflow-hidden rounded-lg border font-mono font-medium tabular-nums outline-none select-none",
        "ease-standard transition-[scale,background-color,border-color,color] duration-(--dur-fast)",
        "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2",
        "data-[force=focus]:ring-ring data-[force=focus]:ring-offset-background data-[force=focus]:ring-2 data-[force=focus]:ring-offset-2",
        sizeClass[size],
        votedDisabled
          ? "border-primary/85 text-primary-foreground bg-card cursor-not-allowed"
          : disabled
            ? "bg-subtle text-muted-foreground border-border cursor-not-allowed"
            : filled
              ? "border-primary text-primary-foreground bg-card cursor-pointer active:scale-[.92]"
              : "border-border bg-card text-foreground hover:bg-brand-soft data-[force=hover]:bg-brand-soft cursor-pointer active:scale-[.92]",
        error ? "is-error" : "",
      ].join(" ")}
    >
      {/* Fill layer: height 0 → 100% when voted. */}
      <span
        aria-hidden="true"
        data-vote-fill=""
        className={[
          "ease-standard absolute inset-x-0 bottom-0 -z-10 transition-[height,background-color] duration-(--dur-slow)",
          // 85% keeps the count at 4.5:1 on the dimmed fill (light theme).
          votedDisabled
            ? "bg-primary/85 h-full"
            : filled
              ? "bg-primary group-hover/vote:bg-primary-hover h-full"
              : "bg-primary h-0",
        ].join(" ")}
      />
      <span
        aria-hidden="true"
        className={[
          "ease-spring inline-flex transition-transform duration-(--dur-slow)",
          filled ? "-translate-y-0.5 scale-[1.12]" : "",
        ].join(" ")}
      >
        <Icon name={locked ? "lock" : "chevron-up"} size={16} />
      </span>
      <CountRoll count={count} />
    </button>
  );

  if (!hasReason) return button;
  return (
    <>
      <Tooltip content={disabledReason}>{button}</Tooltip>
      {/* Announced without hover: the button's description (VOTE-AC-09). */}
      <span id={reasonId} hidden>
        {disabledReason}
      </span>
    </>
  );
}

/** Odometer: a two-line strip keyed by count so each change animates once. */
function CountRoll({ count }: { count: number }) {
  const [prev, setPrev] = useState(count);
  const [from, setFrom] = useState<number | null>(null);
  if (count !== prev) {
    setFrom(prev);
    setPrev(count);
  }

  let strip: number[] = [count];
  let animation = "";
  if (from !== null && from < count) {
    strip = [from, count];
    animation = "animate-vote-roll-up";
  } else if (from !== null && from > count) {
    strip = [count, from];
    animation = "animate-vote-roll-down";
  }

  return (
    <span aria-hidden="true" className="block h-[18px] overflow-hidden">
      <span
        key={`${from ?? "x"}-${count}`}
        className={`flex flex-col leading-[18px] ${animation}`}
      >
        {strip.map((n, i) => (
          <span key={i} className="block h-[18px] text-center">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}
