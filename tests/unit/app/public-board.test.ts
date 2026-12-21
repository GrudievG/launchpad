import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/server/errors";

class NotFoundMarker extends Error {}

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundMarker();
  },
}));
const cacheLife = vi.fn();
const cacheTag = vi.fn();
vi.mock("next/cache", () => ({
  cacheLife: (...a: unknown[]) => cacheLife(...a),
  cacheTag: (...a: unknown[]) => cacheTag(...a),
}));
const getPublicBoard = vi.fn();
vi.mock("@/server/org/queries", () => ({
  getPublicBoard: (...a: unknown[]) => getPublicBoard(...a),
}));

import { getOrgPublicCached } from "@/app/[orgSlug]/_lib/cached";
import { loadPublicBoard } from "@/app/[orgSlug]/_lib/public-board";

const ORG_ID = "0193f1c2-7a3b-7c4d-8e5f-6a7b8c9d0e1f";
const found = {
  org: { id: ORG_ID, name: "Acme", slug: "acme" },
  board: { id: "b", name: "Feedback", isDefault: true },
};

beforeEach(() => {
  getPublicBoard.mockReset();
  cacheLife.mockReset();
  cacheTag.mockReset();
});

describe("public board page guard (loadPublicBoard)", () => {
  it("ORG-EC-05: the public board page maps an unknown org to the not-found page", async () => {
    getPublicBoard.mockRejectedValue(new NotFoundError());
    await expect(loadPublicBoard("nope")).rejects.toBeInstanceOf(
      NotFoundMarker,
    );
  });

  it("ORG-AC-04: the public board page returns the board for a known org", async () => {
    getPublicBoard.mockResolvedValue(found);
    await expect(loadPublicBoard("acme")).resolves.toEqual({
      id: ORG_ID,
      name: "Acme",
      slug: "acme",
      boardName: "Feedback",
    });
  });

  it("ORG-EC-05: the public board page re-throws unexpected errors", async () => {
    const boom = new Error("db down");
    getPublicBoard.mockRejectedValue(boom);
    await expect(loadPublicBoard("acme")).rejects.toBe(boom);
  });
});

describe("getOrgPublicCached", () => {
  it("ORG-AC-04: caches only public org fields, tagged with the org tag, for hours", async () => {
    getPublicBoard.mockResolvedValue(found);
    await expect(getOrgPublicCached("acme")).resolves.toEqual({
      id: ORG_ID,
      name: "Acme",
      slug: "acme",
      boardName: "Feedback",
    });
    expect(cacheTag).toHaveBeenCalledWith(`org:${ORG_ID}`);
    expect(cacheLife).toHaveBeenCalledWith("hours");
  });

  it("ORG-EC-05: an unknown slug is null and cached only briefly", async () => {
    getPublicBoard.mockRejectedValue(new NotFoundError());
    await expect(getOrgPublicCached("nope")).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith("seconds");
  });
});
