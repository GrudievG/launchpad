import { createHash } from "node:crypto";

// Content versions judged by moderation (MOD-EC-05). Check rows and re-check
// events use the same strings, so a stale result is a plain string compare.

/** Posts and comments: String(updated_at ms) (only content edits bump it). */
export { contentVersion } from "@/server/posts/access";

/** Display names: sha-256 hex of the name (user.name has no own version). */
export function nameVersion(name: string): string {
  return createHash("sha256").update(name, "utf8").digest("hex");
}
