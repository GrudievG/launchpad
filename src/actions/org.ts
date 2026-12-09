"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionResult } from "./_lib/define-action";
import { createOrgCore } from "./_lib/cores";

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
