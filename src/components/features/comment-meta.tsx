import { formatDate, isoDate } from "@/lib/dates";

// Names that stand for nobody (COMMENT-AC-01, MOD-AC-12): the avatar shows
// the generic icon, never initials of the placeholder.
const PLACEHOLDER_NAMES = new Set(["Deleted user", "Anonymous user"]);

export const avatarName = (name: string): string =>
  PLACEHOLDER_NAMES.has(name) ? "" : name;

export function CommentDate({ date }: { date: Date }) {
  return <time dateTime={isoDate(date)}>{formatDate(date)}</time>;
}
