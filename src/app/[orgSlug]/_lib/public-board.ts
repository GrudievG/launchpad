import { notFound } from "next/navigation";
import { cache } from "react";
import { NotFoundError } from "@/server/errors";
import { getPublicBoard } from "@/server/org/queries";

/**
 * The public board for `/<orgSlug>` (ORG-AC-04), or notFound() for an
 * unknown org or one without a default board (ORG-EC-05). The Proxy already
 * answered 404 for those; this is defence in depth. Deduped per request so
 * metadata and the page share one read.
 */
export const loadPublicBoard = cache(async (orgSlug: string) => {
  try {
    return await getPublicBoard(orgSlug);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
});
