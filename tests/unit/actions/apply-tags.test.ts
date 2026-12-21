import { describe, expect, it, vi } from "vitest";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ updateTag }));

const { applyTags } = await import("@/actions/_lib/apply-tags");

describe("applyTags", () => {
  it("calls updateTag once per distinct tag and drops tags from the result", () => {
    const res = applyTags({
      ok: true,
      data: { n: 1 },
      tags: ["post:1", "board:o", "post:1"],
    });
    expect(updateTag.mock.calls).toEqual([["post:1"], ["board:o"]]);
    expect(res).toEqual({ ok: true, data: { n: 1 } });
  });

  it("calls nothing on a failure", () => {
    updateTag.mockClear();
    const res = applyTags({
      ok: false,
      error: { code: "forbidden", message: "No" },
      tags: [],
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(res).toEqual({
      ok: false,
      error: { code: "forbidden", message: "No" },
    });
  });
});
