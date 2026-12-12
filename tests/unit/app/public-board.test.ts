import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/errors";

class NotFoundMarker extends Error {}

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundMarker();
  },
}));
const getPublicBoard = vi.fn();
vi.mock("@/server/org/queries", () => ({
  getPublicBoard: (...a: unknown[]) => getPublicBoard(...a),
}));

import { loadPublicBoard } from "@/app/[orgSlug]/_lib/public-board";

beforeEach(() => {
  getPublicBoard.mockReset();
});

describe("public board page guard (loadPublicBoard)", () => {
  it("ORG-EC-05: the public board page maps an unknown org to the not-found page", async () => {
    getPublicBoard.mockRejectedValue(new NotFoundError());
    await expect(loadPublicBoard("nope")).rejects.toBeInstanceOf(
      NotFoundMarker,
    );
  });

  it("ORG-AC-04: the public board page returns the board for a known org", async () => {
    const result = { org: { slug: "acme" }, board: { isDefault: true } };
    getPublicBoard.mockResolvedValue(result);
    await expect(loadPublicBoard("acme")).resolves.toBe(result);
  });

  it("ORG-EC-05: the public board page re-throws unexpected errors", async () => {
    const boom = new Error("db down");
    getPublicBoard.mockRejectedValue(boom);
    await expect(loadPublicBoard("acme")).rejects.toBe(boom);
  });
});
