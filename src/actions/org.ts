"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { applyTags } from "./_lib/apply-tags";
import type { ActionResult } from "./_lib/define-action";
import { createOrgCore, renameOrgCore, switchOrgCore } from "./_lib/cores";

/**
 * Public POST endpoint: all checks (session, zod, demo, slug rules, rate
 * limit) run in createOrgCore. On success it redirects to the new org's admin
 * area (ORG-AC-02); otherwise it returns the error result for the form.
 */
export async function createOrgAction(
  input: unknown,
): Promise<ActionResult<never>> {
  const result = await createOrgCore(await headers(), input);
  if (!result.ok) return result;
  redirect(result.data.redirectTo);
}

/**
 * Public POST endpoint (ORG-AC-05): membership is checked in switchOrgCore.
 * On success it opens the chosen org's admin area.
 */
export async function switchOrgAction(
  input: unknown,
): Promise<ActionResult<never>> {
  const result = await switchOrgCore(await headers(), input);
  if (!result.ok) return result;
  redirect(result.data.redirectTo);
}

/**
 * Public POST endpoint (ORG-AC-10): Admin/Owner only, name only. On success
 * the org tag is expired (the public board caches the name) and the current
 * route re-renders so the header and settings show the new name.
 */
export async function renameOrgAction(
  input: unknown,
): Promise<ActionResult<{ name: string }>> {
  const result = applyTags(await renameOrgCore(await headers(), input));
  if (result.ok) refresh();
  return result;
}
