"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { updateModerationSettingsCore } from "./_lib/public-cores";

/**
 * Public POST endpoint (MOD-AC-08/11): Admin/Owner only, checked in the
 * core. Settings aren't shown on public pages, so no tags (design §5.6);
 * on success the settings page re-renders with the saved values.
 */
export async function updateModerationSettingsAction(input: unknown) {
  const result = await updateModerationSettingsCore(await headers(), input);
  if (result.ok) refresh();
  return result;
}
