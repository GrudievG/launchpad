import { describe, expect, it } from "vitest";
import { orderComments } from "@/components/features/comment-order";

const c = (
  id: string,
  day: number,
  opts: { isOfficial?: boolean; deleted?: boolean } = {},
) => ({
  id,
  createdAt: new Date(Date.UTC(2026, 11, day)),
  isOfficial: opts.isOfficial ?? false,
  deleted: opts.deleted ?? false,
});

describe("comment order", () => {
  it("COMMENT-AC-03: official replies are pinned first (oldest first), then the rest oldest → newest", () => {
    const out = orderComments(
      [c("a", 1), c("off2", 5, { isOfficial: true }), c("b", 3)],
      [c("held", 2), c("off1", 4, { isOfficial: true })],
    );
    expect(out.map((x) => x.id)).toEqual(["off1", "off2", "a", "held", "b"]);
  });

  it("COMMENT-AC-05: a deleted official reply leaves the pinned group and sorts by date", () => {
    const out = orderComments(
      [
        c("off-deleted", 1, { isOfficial: true, deleted: true }),
        c("off", 4, { isOfficial: true }),
        c("a", 2),
        c("b", 3),
      ],
      [],
    );
    expect(out.map((x) => x.id)).toEqual(["off", "off-deleted", "a", "b"]);
  });
});
