import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { defineAction } from "@/actions/_lib/define-action";
import { db } from "@/server/db/client";
import { member } from "@/server/db/schema";
import { ConflictError, ForbiddenError } from "@/server/errors";
import { headersWith, signIn } from "../helpers/auth";
import { createOrgRow } from "../helpers/db";

describe("defineAction", () => {
  it("AUTH-AC-09: an unauthenticated call is rejected before validation or business logic", async () => {
    const parse = vi.fn();
    const handler = vi.fn();
    const act = defineAction({ schema: z.any().superRefine(parse) }, handler);
    expect(await act(new Headers(), {})).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "unauthorized" }),
    });
    expect(parse).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });

  it("runs the handler with the user and returns its data", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const act = defineAction(
      { schema: z.object({ n: z.number() }) },
      async (ctx, input) => ({ id: ctx.user.id, n: input.n * 2 }),
    );
    expect(await act(headersWith(cookies), { n: 2 })).toEqual({
      ok: true,
      data: { id: user.id, n: 4 },
    });
  });

  it("defineAction returns field errors for invalid input after auth passes", async () => {
    const { cookies } = await signIn("a@x.com");
    const handler = vi.fn();
    const act = defineAction(
      { schema: z.object({ name: z.string().min(1, "Required") }) },
      handler,
    );
    const res = await act(headersWith(cookies), { name: "" });
    expect(res).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: "invalid",
        fieldErrors: { name: "Required" },
      }),
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("defineAction checks membership before validation for org-scoped actions", async () => {
    const { cookies } = await signIn("a@x.com");
    await createOrgRow({ slug: "acme" });
    const handler = vi.fn();
    const act = defineAction(
      {
        schema: z.object({ slug: z.string(), name: z.string().min(1) }),
        org: {
          slugFrom: (i) => (i as { slug: string }).slug,
          minRole: "member",
        },
      },
      handler,
    );
    const res = await act(headersWith(cookies), { slug: "acme", name: "" });
    expect(res).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "not_found" }),
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("ORG-EC-07: an org-scoped action returns not_found for a non-member and for an unknown org", async () => {
    const { cookies } = await signIn("a@x.com");
    await createOrgRow({ slug: "acme" });
    const handler = vi.fn();
    const act = defineAction(
      {
        schema: z.object({ slug: z.string() }),
        org: {
          slugFrom: (i) => (i as { slug: string }).slug,
          minRole: "member",
        },
      },
      handler,
    );
    for (const slug of ["acme", "no-such-org"]) {
      expect(await act(headersWith(cookies), { slug })).toEqual({
        ok: false,
        error: expect.objectContaining({ code: "not_found" }),
      });
    }
    expect(handler).not.toHaveBeenCalled();
  });

  it("passes member and org to the handler for org-scoped actions", async () => {
    const { cookies, user } = await signIn("a@x.com");
    const org = await createOrgRow({ slug: "acme" });
    await db
      .insert(member)
      .values({ organizationId: org.id, userId: user.id, role: "admin" });
    const act = defineAction(
      {
        schema: z.object({ slug: z.string() }),
        org: {
          slugFrom: (i) => (i as { slug: string }).slug,
          minRole: "admin",
        },
      },
      async (ctx) => ({ org: ctx.org?.id, role: ctx.member?.role }),
    );
    expect(await act(headersWith(cookies), { slug: "acme" })).toEqual({
      ok: true,
      data: { org: org.id, role: "admin" },
    });
  });

  it("a slugFrom that throws or returns a non-string is not found", async () => {
    const { cookies } = await signIn("a@x.com");
    for (const slugFrom of [
      () => {
        throw new Error("boom");
      },
      () => 42 as unknown as string,
    ]) {
      const act = defineAction(
        { schema: z.any(), org: { slugFrom, minRole: "member" } },
        vi.fn(),
      );
      expect(await act(headersWith(cookies), {})).toEqual({
        ok: false,
        error: expect.objectContaining({ code: "not_found" }),
      });
    }
  });

  it("maps domain errors to results and rethrows unknown errors", async () => {
    const { cookies } = await signIn("a@x.com");
    const forbidden = defineAction({ schema: z.any() }, async () => {
      throw new ForbiddenError("Disabled in the shared demo");
    });
    expect(await forbidden(headersWith(cookies), {})).toEqual({
      ok: false,
      error: { code: "forbidden", message: "Disabled in the shared demo" },
    });
    const conflict = defineAction({ schema: z.any() }, async () => {
      throw new ConflictError("slug", "Slug taken");
    });
    expect(await conflict(headersWith(cookies), {})).toEqual({
      ok: false,
      error: {
        code: "conflict",
        message: "Slug taken",
        fieldErrors: { slug: "Slug taken" },
      },
    });
    const boom = defineAction({ schema: z.any() }, async () => {
      throw new Error("boom");
    });
    await expect(boom(headersWith(cookies), {})).rejects.toThrow("boom");
  });
});
