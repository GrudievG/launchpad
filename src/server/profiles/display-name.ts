type NameState = "published" | "pending" | "hidden";

/**
 * Public name of an author in one org (POST-AC-06, COMMENT-AC-01, MOD-AC-12).
 * `author` null = account deleted. A held name (or an empty one) is never
 * replaced by anything derived from the email (POST-AC-12). `placeholder`
 * marks "Deleted user" / "Anonymous user", which stand for nobody (the
 * avatar shows no initials for them).
 */
export function authorName(
  author: { name: string } | null,
  profile: { nameModerationState: NameState } | null,
): { name: string; placeholder: boolean } {
  if (!author) return { name: "Deleted user", placeholder: true };
  if (profile && profile.nameModerationState !== "published")
    return { name: "Anonymous user", placeholder: true };
  const name = author.name.trim();
  return name === ""
    ? { name: "Anonymous user", placeholder: true }
    : { name, placeholder: false };
}

export function displayName(
  author: { name: string } | null,
  profile: { nameModerationState: NameState } | null,
): string {
  return authorName(author, profile).name;
}
