type NameState = "published" | "pending" | "hidden";

/**
 * Public name of an author in one org (POST-AC-06, COMMENT-AC-01, MOD-AC-12).
 * `author` null = account deleted. A held name (or an empty one) is never
 * replaced by anything derived from the email (POST-AC-12).
 */
export function displayName(
  author: { name: string } | null,
  profile: { nameModerationState: NameState } | null,
): string {
  if (!author) return "Deleted user";
  if (profile && profile.nameModerationState !== "published")
    return "Anonymous user";
  const name = author.name.trim();
  return name === "" ? "Anonymous user" : name;
}
