import { parseBoardQuery } from "@/lib/board-query";
import { decodeCursor } from "@/server/posts/cursor";
import {
  getBoardPageCached,
  getOrgPublicCached,
} from "@/app/[orgSlug]/_lib/cached";
import { viewerStateFor } from "@/app/[orgSlug]/_lib/viewer";

/**
 * Load more (POST-AC-02, design §5.6): the next page of the public board
 * from the same cached read as the page, plus the viewer's voted ids among
 * those rows. A read, so a GET route rather than a Server Action. The page
 * size is fixed server-side (20); no client limit is read.
 */
export async function GET(
  request: Request,
  ctx: RouteContext<"/api/boards/[orgSlug]/posts">,
) {
  const { orgSlug } = await ctx.params;
  const sp = new URL(request.url).searchParams;
  const query = parseBoardQuery(sp.get("sort"), sp.get("status"));
  const cursor = sp.get("cursor");
  if (!query || (cursor !== null && !decodeCursor(cursor, query.sort)))
    return Response.json({ error: "invalid_cursor" }, { status: 400 });

  const org = await getOrgPublicCached(orgSlug);
  if (!org) return Response.json({ error: "not_found" }, { status: 404 });

  const page = await getBoardPageCached(
    org.id,
    query.sort,
    query.status,
    cursor,
  );
  const viewer = await viewerStateFor(
    request.headers,
    org.id,
    page.rows.map((r) => r.id),
  );
  return Response.json(
    {
      rows: page.rows,
      nextCursor: page.nextCursor,
      voted: [...viewer.votedPostIds],
    },
    // Per-viewer (voted ids): never in a shared cache.
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
