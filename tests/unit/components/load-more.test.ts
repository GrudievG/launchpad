import { describe, expect, it, vi } from "vitest";

// LoadMore.tsx is a client component; only its pure helper is under test.
vi.mock("@/actions/votes", () => ({ setVoteAction: vi.fn() }));

const { appendUnseen } = await import("@/components/features/LoadMore");

const row = (id: string) => ({
  id,
  publicId: id,
  title: id,
  excerpt: "",
  status: "open" as const,
  voteCount: 0,
  commentCount: 0,
});

describe("appendUnseen", () => {
  it("POST-AC-02: Load more never repeats a row already on the board (Top reorders after votes)", () => {
    const shown = [row("c")];
    const fetched = [row("a"), row("c"), row("d"), row("d")];
    expect(appendUnseen(["a", "b"], shown, fetched).map((r) => r.id)).toEqual([
      "c",
      "d",
    ]);
  });
});
