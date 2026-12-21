import { createHash } from "node:crypto";

// Content versions judged by moderation (MOD-EC-05). Check rows and re-check
// events use the same strings, so a stale result is a plain string compare.

/** Posts and comments: String(updated_at ms) (only content edits bump it). */
export { contentVersion } from "@/server/posts/access";

/**
 * Display names: `{user.updated_at ms}:{sha-256 hex of the name}`. The save
 * time makes every save a new version, so re-saving an earlier name (A → B →
 * A) gets a fresh re-check event id instead of one Inngest dedupes.
 * setDisplayName bumps updated_at. The stale guard compares only the hash
 * (nameHashOf): a verdict on identical text stays valid even if something
 * else touched the user row meanwhile.
 */
export function nameVersion(name: string, savedAt: Date): string {
  const hash = createHash("sha256").update(name, "utf8").digest("hex");
  return `${savedAt.getTime()}:${hash}`;
}

/** The name-hash part of a profile version (everything after the first ":"). */
export function nameHashOf(version: string): string {
  return version.slice(version.indexOf(":") + 1);
}
