"use client";

import { useState } from "react";
import { Button } from "@/components/primitives";
import type { BoardQuery } from "@/lib/board-query";
import { PostRow, type PostRowData } from "./PostRow";

type Page = { rows: PostRowData[]; nextCursor: string | null; voted: string[] };

/**
 * Appends the fetched rows not shown yet. Under Top, a vote can move a row
 * across the cursor, so it may come back on the next page; the first copy
 * (server page or an earlier Load more) wins.
 */
export function appendUnseen(
  firstPageIds: string[],
  shown: PostRowData[],
  fetched: PostRowData[],
): PostRowData[] {
  const seen = new Set([...firstPageIds, ...shown.map((r) => r.id)]);
  const fresh = fetched.filter((r) => {
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    return true;
  });
  return [...shown, ...fresh];
}

/**
 * "Load more" (POST-AC-02): fetches the next 20 from the Load more route
 * and appends them; at the end, "That's all N ideas." Keyed by the query
 * by its parent, so a new sort or filter starts over.
 */
export function LoadMore({
  slug,
  query,
  initialCursor,
  total,
  firstPageIds,
}: {
  slug: string;
  query: BoardQuery;
  initialCursor: string | null;
  total: number;
  /** Rows the server already rendered; never appended again. */
  firstPageIds: string[];
}) {
  const [rows, setRows] = useState<PostRowData[]>([]);
  const [voted, setVoted] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState(initialCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  async function loadMore() {
    if (!cursor) return;
    setLoading(true);
    setFailed(false);
    try {
      const p = new URLSearchParams({ cursor });
      if (query.sort !== "top") p.set("sort", query.sort);
      if (query.status !== "default") p.set("status", query.status);
      const res = await fetch(`/api/boards/${slug}/posts?${p}`);
      if (!res.ok) throw new Error(`Load more: ${res.status}`);
      const page = (await res.json()) as Page;
      setRows((prev) => appendUnseen(firstPageIds, prev, page.rows));
      setVoted((prev) => new Set([...prev, ...page.voted]));
      setCursor(page.nextCursor);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {rows.length > 0 ? (
        <ul className="flex flex-col">
          {rows.map((row) => (
            <PostRow
              key={row.id}
              slug={slug}
              row={row}
              voted={voted.has(row.id)}
            />
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col items-center gap-2 border-t pt-6">
        {cursor ? (
          <>
            <Button
              variant="outline"
              loading={loading}
              loadingLabel="Loading…"
              onClick={loadMore}
            >
              Load more
            </Button>
            {failed ? (
              <p role="alert" className="text-destructive text-sm">
                Couldn&apos;t load more ideas. Try again.
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground text-sm">
            That&apos;s all {total} {total === 1 ? "idea" : "ideas"}.
          </p>
        )}
      </div>
    </>
  );
}
