import type { Sort, StatusFilter } from "@/server/posts/board";

// Board sort and status filter in the URL (design §5.6): `?sort=new&status=planned`.
// The defaults (Top, "All except Closed") have no params, so links stay short.

export type BoardQuery = { sort: Sort; status: StatusFilter };

export const DEFAULT_BOARD_QUERY: BoardQuery = {
  sort: "top",
  status: "default",
};

/** Statuses a visitor can filter by (merged posts are never listed). */
export const FILTER_STATUSES = [
  "all",
  "open",
  "under_review",
  "planned",
  "in_progress",
  "shipped",
  "closed",
] as const satisfies readonly StatusFilter[];

const isFilter = (s: string): s is (typeof FILTER_STATUSES)[number] =>
  (FILTER_STATUSES as readonly string[]).includes(s);

/**
 * Strict parse (Load more route): an absent param is the default; anything
 * unknown is null. `sort=top` is accepted as the explicit default.
 */
export function parseBoardQuery(
  sort: string | null | undefined,
  status: string | null | undefined,
): BoardQuery | null {
  let s: Sort;
  if (sort === null || sort === undefined || sort === "top") s = "top";
  else if (sort === "new") s = "new";
  else return null;

  let f: StatusFilter;
  if (status === null || status === undefined) f = "default";
  else if (isFilter(status)) f = status;
  else return null;

  return { sort: s, status: f };
}

/** Lenient parse (board page): unknown values fall back to the default. */
export function boardQueryFrom(
  sp: Record<string, string | string[] | undefined>,
): BoardQuery {
  const one = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : undefined;
  const sort = parseBoardQuery(one(sp.sort), undefined)?.sort ?? "top";
  const status =
    parseBoardQuery(undefined, one(sp.status))?.status ?? "default";
  return { sort, status };
}

/** URL search string for a query, without the defaults ("" for the default). */
export function boardSearch(q: BoardQuery): string {
  const p = new URLSearchParams();
  if (q.sort !== "top") p.set("sort", q.sort);
  if (q.status !== "default") p.set("status", q.status);
  const s = p.toString();
  return s ? `?${s}` : "";
}
