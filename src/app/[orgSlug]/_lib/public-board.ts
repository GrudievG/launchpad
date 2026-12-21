import { notFound } from "next/navigation";
import { cache } from "react";
import { getOrgPublicCached } from "./cached";

/**
 * The public board's org for `/<orgSlug>` (ORG-AC-04), or notFound() for an
 * unknown org or one without a default board (ORG-EC-05; the status may be
 * 200 because pages stream, ADR-0012). The read is cached across requests
 * and deduped per request, so metadata and the page share it.
 */
export const loadPublicBoard = cache(async (orgSlug: string) => {
  const org = await getOrgPublicCached(orgSlug);
  if (!org) notFound();
  return org;
});
