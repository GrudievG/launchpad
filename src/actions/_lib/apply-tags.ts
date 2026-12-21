import { updateTag } from "next/cache";
import type { ActionResult } from "./define-action";
import type { PublicActionResult } from "./define-public-action";

/**
 * Expires each returned cache tag (read-your-own-writes, design §5.6) and
 * returns the plain result for the client. `updateTag` works only inside a
 * Server Action, so only the "use server" wrappers call this; the cores stay
 * framework-free.
 */
export function applyTags<T>(r: PublicActionResult<T>): ActionResult<T> {
  for (const tag of new Set(r.tags)) updateTag(tag);
  if (r.ok) return { ok: true, data: r.data };
  return { ok: false, error: r.error };
}
