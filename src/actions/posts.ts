"use server";

import { headers } from "next/headers";
import { applyTags } from "./_lib/apply-tags";
import {
  createPostCore,
  deletePostCore,
  editPostCore,
} from "./_lib/public-cores";

// Public POST endpoints: every check (session, org, post visibility, ban,
// status, rate limit, zod) runs in the cores (definePublicAction). The
// returned cache tags are expired here with updateTag (design §5.6).

/** POST-AC-04: the client navigates to `redirectTo` (published or held). */
export async function createPostAction(input: unknown) {
  return applyTags(await createPostCore(await headers(), input));
}

/** POST-AC-07: the author's edit; re-moderated. */
export async function editPostAction(input: unknown) {
  return applyTags(await editPostCore(await headers(), input));
}

/** POST-AC-09: the client navigates to `redirectTo` (the board). */
export async function deletePostAction(input: unknown) {
  return applyTags(await deletePostCore(await headers(), input));
}
