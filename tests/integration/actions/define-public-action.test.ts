import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { definePublicAction } from "@/actions/_lib/define-public-action";
import {
  createPostCore,
  deletePostCore,
  editPostCore,
  setVoteCore,
} from "@/actions/_lib/public-cores";
import { headersWith } from "../helpers/auth";
import { denyRateLimits, signInAs } from "../helpers/actors";
import {
  addMember,
  ban,
  makeOrg,
  makePost,
  makeUser,
} from "../helpers/factories";
import { captureEvents } from "../helpers/moderation";

const KEY = "0193f1a0-0000-7000-8000-000000000001";

beforeEach(() => {
  captureEvents();
});

const failure = (code: string, message?: string) => ({
  ok: false,
  error: expect.objectContaining(
    message === undefined ? { code } : { code, message },
  ),
  tags: [],
});

describe("definePublicAction: check order (design §5.3)", () => {
  it("signed out + unknown org → unauthorized", async () => {
    const res = await setVoteCore(headersWith(), {
      orgSlug: "no-such-org",
      publicId: "x",
      voted: true,
    });
    expect(res).toEqual(failure("unauthorized"));
  });

  it("unknown org + bad input → not_found", async () => {
    const { h } = await signInAs("a@x.com");
    const res = await createPostCore(h, {
      orgSlug: "no-such-org",
      title: "ab",
      body: "",
      idempotencyKey: "not-a-uuid",
    });
    expect(res).toEqual(failure("not_found"));
  });

  it("held post (stranger) + banned → not_found", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    const { h, user } = await signInAs("a@x.com");
    await ban(org, user);
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res).toEqual(failure("not_found"));
  });

  it("an unknown post id → not_found", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: "nope",
      voted: true,
    });
    expect(res).toEqual(failure("not_found"));
  });

  it("another org's post → not_found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const post = await makePost(other, await makeUser());
    const { h } = await signInAs("a@x.com");
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res).toEqual(failure("not_found"));
  });

  it("banned + closed post → forbidden with the ban copy", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { status: "closed" });
    const { h, user } = await signInAs("a@x.com");
    await ban(org, user);
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res).toEqual(failure("forbidden", "You can't vote on this board"));
  });

  it("closed + rate-limited → the status copy", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { status: "closed" });
    const { h } = await signInAs("a@x.com");
    denyRateLimits();
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res).toEqual(failure("forbidden", "Voting is closed for this idea"));
  });

  it("rate-limited + invalid input → rate_limited", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    denyRateLimits();
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "ab",
      body: "",
      idempotencyKey: KEY,
    });
    expect(res).toEqual(
      failure(
        "rate_limited",
        "You're posting too fast. Try again in a little while.",
      ),
    );
  });

  it("POST-EC-16: a banned author can't edit or delete their own post", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    await ban(org, user);
    const copy = `You can't change ideas on the ${org.name} board.`;
    expect(
      await editPostCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        title: "New title",
        body: "",
      }),
    ).toEqual(failure("forbidden", copy));
    expect(
      await deletePostCore(h, { orgSlug: org.slug, publicId: post.publicId }),
    ).toEqual(failure("forbidden", copy));
  });

  it("a held post is forbidden (not hidden) for its author when voting", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user, { moderationState: "pending" });
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: false,
    });
    expect(res).toEqual(failure("forbidden", "Voting opens once approved"));
  });

  it("the handler gets the user's created_at, membership and profile from the DB", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "admin");
    const handler = vi.fn(async (ctx) => ({
      data: {
        createdAt: ctx.user.createdAt,
        role: ctx.member?.role ?? null,
        profile: ctx.profile,
        org: ctx.org.id,
      },
      tags: ["t"],
    }));
    const act = definePublicAction(
      {
        schema: z.object({ orgSlug: z.string() }),
        slugFrom: (raw) => (raw as { orgSlug: string }).orgSlug,
        banned: () => "banned",
      },
      handler,
    );
    const res = await act(h, { orgSlug: org.slug, isMember: false });
    expect(res).toEqual({
      ok: true,
      data: {
        createdAt: user.createdAt,
        role: "admin",
        profile: null,
        org: org.id,
      },
      tags: ["t"],
    });
  });

  it("a member row with an unknown role is not a member (hasRole, like viewer.ts)", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "guest" as "member");

    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res).toEqual(failure("not_found"));

    const handler = vi.fn(async (ctx) => ({
      data: ctx.member,
      tags: [],
    }));
    const act = definePublicAction(
      {
        schema: z.object({ orgSlug: z.string() }),
        slugFrom: (raw) => (raw as { orgSlug: string }).orgSlug,
        banned: () => "banned",
      },
      handler,
    );
    expect(await act(h, { orgSlug: org.slug })).toEqual({
      ok: true,
      data: null,
      tags: [],
    });
  });

  it("a slugFrom that throws or returns a non-string is not found", async () => {
    const { h } = await signInAs("a@x.com");
    for (const slugFrom of [
      () => {
        throw new Error("boom");
      },
      () => 42 as unknown as string,
    ]) {
      const handler = vi.fn();
      const act = definePublicAction(
        { schema: z.any(), slugFrom, banned: () => "banned" },
        handler,
      );
      expect(await act(h, {})).toEqual(failure("not_found"));
      expect(handler).not.toHaveBeenCalled();
    }
  });

  it("unknown errors are rethrown", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const act = definePublicAction(
      {
        schema: z.any(),
        slugFrom: () => org.slug,
        banned: () => "banned",
      },
      async () => {
        throw new Error("boom");
      },
    );
    await expect(act(h, {})).rejects.toThrow("boom");
  });
});
