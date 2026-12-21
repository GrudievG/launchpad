import { and, count, desc, eq, ne, sql, type SQL } from "drizzle-orm";
import { plainText } from "@/lib/plain-text";
import { db } from "@/server/db/client";
import { posts, type Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ValidationError } from "@/server/errors";
import { decodeCursor, encodeCursor, type Sort } from "./cursor";

export { decodeCursor, encodeCursor, type Cursor, type Sort } from "./cursor";

export type PostStatus = Post["status"];
/** `default` = every status except Closed (POST-AC-03); merged never listed. */
export type StatusFilter = "default" | "all" | PostStatus;

export type BoardRow = {
  id: string;
  publicId: string;
  title: string;
  /** First 300 characters of the body (the card shows a short body). */
  excerpt: string;
  status: PostStatus;
  voteCount: number;
  commentCount: number;
  createdAt: Date;
};

/** Board excerpt: the body as plain text, its first 300 characters. */
const EXCERPT = 300;
// Raw Markdown read per row before plainText (markup is dropped, so read
// more than EXCERPT; a body cut here only loses text past the excerpt).
const EXCERPT_SOURCE = EXCERPT * 10;

function excerptOf(body: string): string {
  return Array.from(plainText(body)).slice(0, EXCERPT).join("");
}
/** Board page size (POST-AC-02): callers may ask for fewer, never more. */
export const BOARD_PAGE_SIZE = 20;

function statusWhere(status: StatusFilter): SQL {
  if (status === "default")
    return and(ne(posts.status, "closed"), ne(posts.status, "merged"))!;
  if (status === "all") return ne(posts.status, "merged");
  // A merged filter lists nothing: merged posts are never on the board.
  return and(eq(posts.status, status), ne(posts.status, "merged"))!;
}

/**
 * One page of the public board (POST-AC-01..03, VOTE-AC-12): published posts
 * of the org's default board. Top = vote_count desc (the denormalized
 * column), New = created_at desc; ties by created_at desc, then id desc.
 * Keyset pagination with an opaque cursor; a malformed cursor or one of the
 * other sort is a ValidationError.
 */
export async function getBoardPage(
  orgId: OrgId,
  q: {
    sort: Sort;
    status: StatusFilter;
    cursor: string | null;
    limit?: number;
  },
): Promise<{ rows: BoardRow[]; nextCursor: string | null; total: number }> {
  const limit = Math.min(q.limit ?? BOARD_PAGE_SIZE, BOARD_PAGE_SIZE);
  const cursor = q.cursor === null ? null : decodeCursor(q.cursor, q.sort);
  if (q.cursor !== null && !cursor)
    throw new ValidationError({ cursor: "Invalid cursor" });

  const board = await tenant(orgId).boards.findDefault();
  if (!board) return { rows: [], nextCursor: null, total: 0 };

  const base = and(
    eq(posts.organizationId, orgId),
    eq(posts.boardId, board.id),
    eq(posts.moderationState, "published"),
    statusWhere(q.status),
  );

  let after: SQL | undefined;
  if (cursor?.sort === "top")
    after = sql`(${posts.voteCount}, ${posts.createdAt}, ${posts.id}) < (${cursor.voteCount}, ${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`;
  else if (cursor?.sort === "new")
    after = sql`(${posts.createdAt}, ${posts.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`;

  const order =
    q.sort === "top"
      ? [desc(posts.voteCount), desc(posts.createdAt), desc(posts.id)]
      : [desc(posts.createdAt), desc(posts.id)];

  const [found, [{ total }]] = await Promise.all([
    db
      .select({
        id: posts.id,
        publicId: posts.publicId,
        title: posts.title,
        bodyStart: sql<string>`left(${posts.body}, ${EXCERPT_SOURCE})`,
        status: posts.status,
        voteCount: posts.voteCount,
        commentCount: posts.commentCount,
        createdAt: posts.createdAt,
        // Full-precision text for the cursor (JS Dates keep only ms).
        createdAtText: sql<string>`${posts.createdAt}::text`,
      })
      .from(posts)
      .where(after ? and(base, after) : base)
      .orderBy(...order)
      .limit(limit + 1),
    db.select({ total: count() }).from(posts).where(base),
  ]);

  const page = found.slice(0, limit);
  const last = page.at(-1);
  const nextCursor =
    found.length > limit && last
      ? encodeCursor(
          q.sort === "top"
            ? {
                sort: "top",
                voteCount: last.voteCount,
                createdAt: last.createdAtText,
                id: last.id,
              }
            : { sort: "new", createdAt: last.createdAtText, id: last.id },
        )
      : null;

  return {
    rows: page.map(({ createdAtText, bodyStart, ...row }) => {
      void createdAtText;
      return { ...row, excerpt: excerptOf(bodyStart) };
    }),
    nextCursor,
    total,
  };
}
