import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "@/server/posts/cursor";

const id = "0193e1a2-7b3c-7def-8123-456789abcdef";
const createdAt = "2026-12-20 10:00:00.123456+00";

const raw = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");

describe("board cursor", () => {
  it("POST-AC-02: a top cursor round-trips", () => {
    const c = { sort: "top" as const, voteCount: 12, createdAt, id };
    expect(decodeCursor(encodeCursor(c), "top")).toEqual(c);
  });

  it("POST-AC-02: a new cursor round-trips", () => {
    const c = { sort: "new" as const, createdAt, id };
    expect(decodeCursor(encodeCursor(c), "new")).toEqual(c);
  });

  it("POST-AC-02: garbage decodes to null", () => {
    expect(decodeCursor("abc", "top")).toBeNull();
    expect(decodeCursor("", "new")).toBeNull();
  });

  it("POST-AC-02: a new cursor decoded as top is null", () => {
    const s = encodeCursor({ sort: "new", createdAt, id });
    expect(decodeCursor(s, "top")).toBeNull();
  });

  it("POST-AC-02: a cursor with a bad id, timestamp or count is null", () => {
    expect(decodeCursor(raw({ s: "new", c: createdAt, i: "x" }), "new")).toBe(
      null,
    );
    expect(decodeCursor(raw({ s: "new", c: "nope", i: id }), "new")).toBe(null);
    expect(
      decodeCursor(raw({ s: "top", v: -1, c: createdAt, i: id }), "top"),
    ).toBe(null);
  });
});
