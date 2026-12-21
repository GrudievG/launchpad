"use server";

import { headers } from "next/headers";
import { applyTags } from "./_lib/apply-tags";
import {
  createCommentCore,
  deleteCommentCore,
  editCommentCore,
} from "./_lib/public-cores";

// Public POST endpoints: every check runs in the cores
// (definePublicAction); post + board tags are expired here on success.

/** COMMENT-AC-02/03/09; official replies need membership (COMMENT-EC-15). */
export async function createCommentAction(input: unknown) {
  return applyTags(await createCommentCore(await headers(), input));
}

/** COMMENT-AC-04/08. */
export async function editCommentAction(input: unknown) {
  return applyTags(await editCommentCore(await headers(), input));
}

/** COMMENT-AC-05/08. */
export async function deleteCommentAction(input: unknown) {
  return applyTags(await deleteCommentCore(await headers(), input));
}
