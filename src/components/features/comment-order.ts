type Ordered = {
  id: string;
  createdAt: Date | string;
  isOfficial: boolean;
  deleted: boolean;
};

/** Pinned on top: a live official reply (a deleted one is just "[deleted]"). */
export const isPinned = (c: Pick<Ordered, "isOfficial" | "deleted">) =>
  c.isOfficial && !c.deleted;

/**
 * Comment order (COMMENT-AC-01/03/05): official replies pinned first,
 * oldest first; then everything else, deleted official replies included,
 * oldest → newest. Merges the published list with the viewer's held ones.
 */
export function orderComments<T extends Ordered>(
  published: T[],
  held: T[],
): T[] {
  const time = (c: T) => new Date(c.createdAt).getTime();
  return [...published, ...held].sort(
    (a, b) =>
      Number(isPinned(b)) - Number(isPinned(a)) ||
      time(a) - time(b) ||
      a.id.localeCompare(b.id),
  );
}
