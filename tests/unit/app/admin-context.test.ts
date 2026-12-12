import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundError, UnauthorizedError } from "@/server/errors";

// notFound() and redirect() never return in Next; the mocks throw markers.
class NotFoundMarker extends Error {}
class RedirectMarker extends Error {
  constructor(readonly url: string) {
    super(url);
  }
}

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new NotFoundMarker();
  },
  redirect: (url: string) => {
    throw new RedirectMarker(url);
  },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const requireUser = vi.fn();
const requireMember = vi.fn();
vi.mock("@/server/auth/guards", () => ({
  requireUser: (...a: unknown[]) => requireUser(...a),
  requireMember: (...a: unknown[]) => requireMember(...a),
}));

import { getAdminContext } from "@/app/admin/[orgSlug]/_lib/admin-context";

beforeEach(() => {
  requireUser.mockReset().mockResolvedValue({ id: "u1" });
  requireMember.mockReset();
});

describe("admin page guard (getAdminContext)", () => {
  it("ORG-EC-05: the admin page maps an unknown org to the not-found page", async () => {
    requireMember.mockRejectedValue(new NotFoundError());
    await expect(getAdminContext("nope")).rejects.toBeInstanceOf(
      NotFoundMarker,
    );
  });

  it("ORG-EC-07: the admin page maps a non-member to the not-found page", async () => {
    requireMember.mockRejectedValue(new NotFoundError());
    await expect(getAdminContext("acme")).rejects.toBeInstanceOf(
      NotFoundMarker,
    );
  });

  it("AUTH-AC-09: the admin page sends a signed-out visitor to login with an encoded returnTo", async () => {
    requireUser.mockRejectedValue(new UnauthorizedError());
    await expect(getAdminContext("acme")).rejects.toMatchObject({
      url: `/login?returnTo=${encodeURIComponent("/admin/acme")}`,
    });
    expect(requireMember).not.toHaveBeenCalled();
  });

  it("ORG-AC-06: the admin page returns user, org and member for a member", async () => {
    requireMember.mockResolvedValue({
      org: { id: "o1" },
      member: { role: "member" },
    });
    await expect(getAdminContext("acme")).resolves.toEqual({
      user: { id: "u1" },
      org: { id: "o1" },
      member: { role: "member" },
    });
    expect(requireMember).toHaveBeenCalledWith("u1", "acme", "member");
  });

  it("ORG-EC-07: the admin page re-throws unexpected errors instead of hiding them as not-found", async () => {
    const boom = new Error("db down");
    requireMember.mockRejectedValue(boom);
    await expect(getAdminContext("acme")).rejects.toBe(boom);
  });
});
