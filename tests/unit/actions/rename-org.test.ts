import { beforeEach, describe, expect, it, vi } from "vitest";

const updateTag = vi.fn();
const refresh = vi.fn();
vi.mock("next/cache", () => ({ updateTag, refresh }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
const renameOrgCore = vi.fn();
vi.mock("@/actions/_lib/cores", () => ({
  renameOrgCore: (...a: unknown[]) => renameOrgCore(...a),
  createOrgCore: vi.fn(),
  switchOrgCore: vi.fn(),
}));

const { renameOrgAction } = await import("@/actions/org");

beforeEach(() => {
  updateTag.mockClear();
  refresh.mockClear();
});

describe("renameOrgAction", () => {
  it("ORG-AC-10: a rename expires the org tag, so the cached public board shows the new name", async () => {
    renameOrgCore.mockResolvedValue({
      ok: true,
      data: { name: "Acme Inc" },
      tags: ["org:o1"],
    });
    await expect(
      renameOrgAction({ orgSlug: "acme", name: "Acme Inc" }),
    ).resolves.toEqual({ ok: true, data: { name: "Acme Inc" } });
    expect(updateTag.mock.calls).toEqual([["org:o1"]]);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("ORG-AC-10: a rejected rename expires nothing", async () => {
    renameOrgCore.mockResolvedValue({
      ok: false,
      error: { code: "not_found", message: "Not found" },
      tags: [],
    });
    await expect(
      renameOrgAction({ orgSlug: "acme", name: "X" }),
    ).resolves.toEqual({
      ok: false,
      error: { code: "not_found", message: "Not found" },
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
