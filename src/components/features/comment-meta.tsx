import { formatDate, isoDate } from "@/lib/dates";
import type { PageComment } from "@/server/posts/public-page";

/**
 * The avatar name of a comment's author: empty (generic icon) for the
 * placeholder names that stand for nobody (COMMENT-AC-01, MOD-AC-12).
 */
export const avatarName = (
  c: Pick<PageComment, "authorName" | "authorPlaceholder">,
): string => (c.authorPlaceholder ? "" : c.authorName);

export function CommentDate({ date }: { date: Date }) {
  return <time dateTime={isoDate(date)}>{formatDate(date)}</time>;
}
