import { describe, expect, it } from "vitest";
import { boardTag, orgTag, postTag } from "@/lib/cache-tags";

describe("cache tags", () => {
  it("builds the exact tag strings of design §5.6", () => {
    expect(boardTag("o1")).toBe("board:o1");
    expect(postTag("p1")).toBe("post:p1");
    expect(orgTag("o1")).toBe("org:o1");
  });
});
