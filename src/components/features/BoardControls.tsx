"use client";

import { useRouter } from "next/navigation";
import {
  SegmentedControl,
  Select,
  statusLabel,
  type SelectOption,
} from "@/components/primitives";
import {
  FILTER_STATUSES,
  boardSearch,
  type BoardQuery,
} from "@/lib/board-query";
import type { Sort, StatusFilter } from "@/server/posts/board";

const SORTS: { value: Sort; label: string }[] = [
  { value: "top", label: "Top" },
  { value: "new", label: "New" },
];

// OQ-31: default "All except Closed"; "All statuses"; then each status.
const STATUS_OPTIONS: SelectOption<StatusFilter>[] = [
  { value: "default", label: "All except Closed" },
  ...FILTER_STATUSES.map((s) => ({
    value: s,
    label: s === "all" ? "All statuses" : statusLabel(s),
  })),
];

/**
 * Sort (Top | New) and status filter (POST-AC-02/03). Both live in the URL
 * so links are shareable; the defaults have no params.
 */
export function BoardControls({
  slug,
  query,
}: {
  slug: string;
  query: BoardQuery;
}) {
  const router = useRouter();
  const go = (q: BoardQuery) =>
    router.push(`/${slug}${boardSearch(q)}`, { scroll: false });

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <SegmentedControl
        label="Sort"
        options={SORTS}
        value={query.sort}
        onChange={(sort) => go({ ...query, sort })}
      />
      <Select
        label="Status"
        options={STATUS_OPTIONS}
        value={query.status}
        onChange={(status) => go({ ...query, status })}
      />
    </div>
  );
}
