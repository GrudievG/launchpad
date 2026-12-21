import type { PostStatus } from "@/server/posts/board";
import { Icon, type IconName } from "./Icon";

export type BadgeStatus = PostStatus | "awaiting" | "hidden" | "official";

const badges: Record<
  BadgeStatus,
  { label: string; className: string; icon?: IconName }
> = {
  open: {
    label: "Open",
    className: "bg-status-open text-status-open-foreground",
  },
  under_review: {
    label: "Under review",
    className: "bg-status-under-review text-status-under-review-foreground",
  },
  planned: {
    label: "Planned",
    className: "bg-status-planned text-status-planned-foreground",
  },
  in_progress: {
    label: "In progress",
    className: "bg-status-in-progress text-status-in-progress-foreground",
  },
  shipped: {
    label: "Shipped",
    className: "bg-status-shipped text-status-shipped-foreground",
  },
  closed: {
    label: "Closed",
    className:
      "bg-status-closed text-status-closed-foreground border-border border",
  },
  merged: {
    label: "Merged",
    className:
      "bg-status-closed text-status-closed-foreground border-border border",
  },
  // Moderation states (DESIGN.md §8): never "Under review".
  awaiting: {
    label: "Awaiting approval",
    className:
      "bg-warning-soft text-warning border-warning-border border border-dashed",
    icon: "clock",
  },
  hidden: {
    label: "Hidden",
    className:
      "bg-destructive-soft text-destructive border-destructive/40 border border-dashed",
    icon: "eye-off",
  },
  official: {
    label: "Official",
    className: "bg-inverse text-inverse-foreground",
  },
};

/** The badge's text, e.g. "Under review" (select options, toasts). */
export const statusLabel = (status: BadgeStatus): string =>
  badges[status].label;

/** Text is always visible; colour is never the only signal (DESIGN.md §2). */
export function StatusBadge({ status }: { status: BadgeStatus }) {
  const badge = badges[status];
  return (
    <span
      data-status={status}
      className={`ease-standard inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap transition-colors duration-(--dur-base) ${badge.className}`}
    >
      {badge.icon ? <Icon name={badge.icon} size={12} /> : null}
      {badge.label}
    </span>
  );
}
