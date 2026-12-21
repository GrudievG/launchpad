import { cacheLife, cacheTag } from "next/cache";
import { boardTag, orgTag } from "@/lib/cache-tags";
import { asOrgId } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";
import {
  getBoardPage,
  type Sort,
  type StatusFilter,
} from "@/server/posts/board";
import { getPublicBoard } from "@/server/org/queries";

// Cached public reads (design §5.6, D2). Only published content and public
// fields; nothing here may depend on the viewer. Errors don't cross a
// "use cache" boundary intact, so expected misses are returned as null and
// cursors are validated by the caller before they get here.

export type OrgPublic = {
  id: string;
  name: string;
  slug: string;
  /** The default board's name, the board page title. */
  boardName: string;
};

/**
 * The org at `/{slug}` with its default board, or null (ORG-EC-05). A miss
 * is cached only briefly, so a new org's board shows up within a minute.
 */
export async function getOrgPublicCached(
  slug: string,
): Promise<OrgPublic | null> {
  "use cache";
  try {
    const { org, board } = await getPublicBoard(slug);
    cacheTag(orgTag(org.id));
    cacheLife("hours");
    return {
      id: org.id,
      name: org.name,
      slug: org.slug,
      boardName: board.name,
    };
  } catch (e) {
    if (!(e instanceof NotFoundError)) throw e;
    cacheLife("seconds");
    return null;
  }
}

/** One board page (POST-AC-01..03); `cursor` must already be valid. */
export async function getBoardPageCached(
  orgId: string,
  sort: Sort,
  status: StatusFilter,
  cursor: string | null,
) {
  "use cache";
  cacheTag(boardTag(orgId), orgTag(orgId));
  cacheLife("hours");
  return getBoardPage(asOrgId(orgId), { sort, status, cursor });
}
