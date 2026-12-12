import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/errors";

// Any DB read fails the test: an invalid slug must be refused before it.
const { select } = vi.hoisted(() => ({
  select: vi.fn(() => {
    throw new Error("unexpected DB query");
  }),
}));
vi.mock("@/server/db/client", () => ({ db: { select } }));

import { getPublicBoard, getPublicPost } from "@/server/org/queries";

beforeEach(() => {
  select.mockClear();
});

describe("getPublicBoard slug format", () => {
  it.each(["robots.txt", "wp-login.php", ".env", "ab", "Acme", "a--b"])(
    "ORG-EC-05: %j is not found without a DB query",
    async (slug) => {
      await expect(getPublicBoard(slug)).rejects.toBeInstanceOf(NotFoundError);
      expect(select).not.toHaveBeenCalled();
    },
  );

  it("ORG-EC-05: a post route under a malformed org slug is not found without a DB query", async () => {
    await expect(getPublicPost("favicon.ico", "abc")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(select).not.toHaveBeenCalled();
  });
});
