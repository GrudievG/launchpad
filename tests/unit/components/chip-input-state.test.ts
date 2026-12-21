import { describe, expect, it } from "vitest";
import { addChip, removeChip } from "@/components/features/chip-input-state";

const opts = { maxItems: 3, maxLength: 10 };

describe("chip input state", () => {
  it("MOD-AC-08: Enter adds a trimmed, lowercased chip", () => {
    expect(addChip(["a"], "  Casino ", opts)).toEqual({
      values: ["a", "casino"],
    });
  });
  it("MOD-AC-08: normalisation matches the server (zero-width stripped, inner spaces kept)", () => {
    expect(addChip([], "A​  B", opts)).toEqual({ values: ["a  b"] });
  });
  it("MOD-AC-08: duplicates and blanks are ignored without an error", () => {
    expect(addChip(["a"], "A", opts)).toEqual({ values: ["a"] });
    expect(addChip(["a"], "   ", opts)).toEqual({ values: ["a"] });
  });
  it("MOD-AC-08: a word over the length limit is refused with a message", () => {
    const r = addChip([], "x".repeat(11), opts);
    expect(r.values).toEqual([]);
    expect(r.error).toBe("Blocked words can be up to 10 characters.");
  });
  it("MOD-AC-08: the item limit is enforced with a message", () => {
    const r = addChip(["a", "b", "c"], "d", opts);
    expect(r.values).toEqual(["a", "b", "c"]);
    expect(r.error).toBe("Block up to 3 words.");
  });
  it("MOD-AC-08: removing a chip drops only that word", () => {
    expect(removeChip(["a", "b", "c"], "b")).toEqual(["a", "c"]);
  });
});
