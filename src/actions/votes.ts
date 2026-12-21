"use server";

import { headers } from "next/headers";
import { applyTags } from "./_lib/apply-tags";
import { setVoteCore } from "./_lib/public-cores";

/**
 * Public POST endpoint (VOTE-AC-01/02, D5): sets the desired vote state.
 * Checks run in setVoteCore; post + board tags are expired on success, so
 * the response carries the fresh count.
 */
export async function setVoteAction(input: unknown) {
  return applyTags(await setVoteCore(await headers(), input));
}
