import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createCommentCore,
  deleteCommentCore,
  editCommentCore,
} from "@/actions/_lib/public-cores";
import { boardTag, orgTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { comments, endUserProfiles } from "@/server/db/schema";
import { contentVersion } from "@/server/moderation/version";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { denyRateLimits, signInAs, storedUser } from "../helpers/actors";
import {
  addMember,
  ban,
  makeComment,
  makeOrg,
  makePost,
  makeUser,
} from "../helpers/factories";
import {
  captureEvents,
  captureEventsWith,
  checksFor,
} from "../helpers/moderation";

const key = (n: number) =>
  `0193f1a0-0000-7000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  captureEvents();
});

async function commentById(id: string) {
  const [row] = await db.select().from(comments).where(eq(comments.id, id));
  return row;
}

describe("createCommentCore", () => {
  it("COMMENT-AC-02: a comment returns its id and state with post + board tags", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Agreed",
      idempotencyKey: key(1),
      official: false,
    });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data).toEqual({
      commentId: expect.any(String),
      state: "published",
    });
    expect(res.tags).toEqual([postTag(post.id), boardTag(org.id)]);
  });

  it("COMMENT-AC-07: empty, whitespace-only and 2,001-character bodies are rejected", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    const cases: [string, string][] = [
      ["", "Write a comment first."],
      ["   \n ", "Write a comment first."],
      ["​", "Write a comment first."],
      ["x".repeat(2001), "Shorten the comment to 2,000 characters."],
    ];
    for (const [body, message] of cases) {
      expect(
        await createCommentCore(h, {
          orgSlug: org.slug,
          publicId: post.publicId,
          body,
          idempotencyKey: key(1),
          official: false,
        }),
      ).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { body: message },
        }),
        tags: [],
      });
    }
    expect(await db.select().from(comments)).toHaveLength(0);
  });

  it("COMMENT-EC-12: the stored body keeps the raw text (sanitising happens at render)", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    const body = "<script>alert(1)</script> [x](javascript:alert(1))";
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body,
      idempotencyKey: key(1),
      official: false,
    });
    if (!res.ok) throw new Error(res.error.message);
    expect((await commentById(res.data.commentId)).body).toBe(body);
  });

  it("COMMENT-EC-15: official: true from a non-member is forbidden", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    expect(
      await createCommentCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        body: "We shipped it",
        idempotencyKey: key(1),
        official: true,
        isMember: true, // forged client field: ignored
      }),
    ).toEqual({
      ok: false,
      error: {
        code: "forbidden",
        message: "Only the team can post official replies.",
      },
      tags: [],
    });
    expect(await db.select().from(comments)).toHaveLength(0);
  });

  it("COMMENT-AC-08: a member's official reply is stored as official (membership from the DB)", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "member");
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "We shipped it",
      idempotencyKey: key(1),
      official: true,
    });
    if (!res.ok) throw new Error(res.error.message);
    const row = await commentById(res.data.commentId);
    expect(row.isOfficial).toBe(true);
    expect(row.moderationState).toBe("published");
  });

  it("COMMENT-EC-06: a banned user gets the comment ban copy", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h, user } = await signInAs("a@x.com");
    await ban(org, user);
    expect(
      await createCommentCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        body: "Hi",
        idempotencyKey: key(1),
        official: false,
      }),
    ).toEqual({
      ok: false,
      error: { code: "forbidden", message: "You can't comment on this board." },
      tags: [],
    });
  });

  it("COMMENT-EC-03: comments on a merged post are rejected", async () => {
    const org = await makeOrg();
    const target = await makePost(org, await makeUser());
    const post = await makePost(org, await makeUser(), {
      status: "merged",
      mergedIntoId: target.id,
    });
    const { h } = await signInAs("a@x.com");
    expect(
      await createCommentCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        body: "Hi",
        idempotencyKey: key(1),
        official: false,
      }),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: {
          code: "forbidden",
          message: "Comments are closed for this idea.",
        },
      }),
    );
  });

  it("COMMENT-EC-07: over the limit → rate_limited", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    denyRateLimits();
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Hi",
      idempotencyKey: key(1),
      official: false,
    });
    expect(res).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "rate_limited" }),
      }),
    );
  });

  it("COMMENT-AC-09: an empty name + displayName saves the name before the comment", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h, user } = await signInAs("a@x.com", "");
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Agreed",
      idempotencyKey: key(1),
      official: false,
      displayName: "Ann",
    });
    if (!res.ok) throw new Error(res.error.message);
    expect((await storedUser(user.id)).name).toBe("Ann");
    const [profile] = await db
      .select()
      .from(endUserProfiles)
      .where(
        and(
          eq(endUserProfiles.organizationId, org.id),
          eq(endUserProfiles.userId, user.id),
        ),
      );
    expect((await checksFor(profile.id)).map((c) => c.targetType)).toContain(
      "profile",
    );
    expect(res.tags).toEqual(
      expect.arrayContaining([
        postTag(post.id),
        boardTag(org.id),
        orgTag(org.id),
      ]),
    );
  });

  it("COMMENT-AC-09: an empty name without displayName is a displayName field error", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com", "");
    expect(
      await createCommentCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        body: "Agreed",
        idempotencyKey: key(1),
        official: false,
      }),
    ).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: "invalid",
        fieldErrors: { displayName: "Enter a name." },
      }),
      tags: [],
    });
    expect(await db.select().from(comments)).toHaveLength(0);
  });

  it("COMMENT-AC-09: a displayName sent by a user who has a name is ignored", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h, user } = await signInAs("a@x.com", "Ann");
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Agreed",
      idempotencyKey: key(1),
      official: false,
      displayName: "Bob",
    });
    expect(res.ok).toBe(true);
    expect((await storedUser(user.id)).name).toBe("Ann");
  });

  it("MOD-EC-01: a comment that times out sends its re-check after commit", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    const statesAtSend: (string | undefined)[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "comment")
        statesAtSend.push(
          (await commentById(e.data.targetId))?.moderationState,
        );
    });
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Hmm [[fake:timeout]]",
      idempotencyKey: key(1),
      official: false,
    });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data.state).toBe("pending");
    const row = await commentById(res.data.commentId);
    expect(events.filter((e) => e.data.targetType === "comment")).toEqual([
      expect.objectContaining({
        data: {
          organizationId: org.id,
          targetType: "comment",
          targetId: row.id,
          version: contentVersion(row.updatedAt),
        },
      }),
    ]);
    expect(statesAtSend).toEqual(["pending"]);
  });

  it("MOD-AC-12: a first comment in an org enqueues the new profile's name re-check after commit", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com", "Ann");
    const visible: boolean[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType !== "profile") return;
      const rows = await db
        .select()
        .from(endUserProfiles)
        .where(eq(endUserProfiles.id, e.data.targetId));
      visible.push(rows.length === 1);
    });
    const res = await createCommentCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      body: "Agreed",
      idempotencyKey: key(1),
      official: false,
    });
    expect(res.ok).toBe(true);
    expect(events.map((e) => e.data.targetType)).toEqual(["profile"]);
    expect(visible).toEqual([true]);
  });
});

describe("editCommentCore / deleteCommentCore", () => {
  it("COMMENT-AC-04: the author edits their comment", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    expect(
      await editCommentCore(h, {
        orgSlug: org.slug,
        commentId: c.id,
        body: "Edited",
      }),
    ).toEqual({
      ok: true,
      data: { commentId: c.id, state: "published" },
      tags: [postTag(post.id), boardTag(org.id)],
    });
    expect((await commentById(c.id)).body).toBe("Edited");
  });

  it("MOD-EC-01: an edit that times out sends the comment re-check after commit", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    const versionsAtSend: string[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "comment")
        versionsAtSend.push(
          contentVersion((await commentById(e.data.targetId)).updatedAt),
        );
    });
    const res = await editCommentCore(h, {
      orgSlug: org.slug,
      commentId: c.id,
      body: "Edited [[fake:timeout]]",
    });
    expect(res.ok && res.data.state).toBe("pending");
    expect(events).toHaveLength(1);
    expect(versionsAtSend).toEqual([events[0].data.version]);
  });

  it("COMMENT-AC-05: the author deletes their comment", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    expect(
      await deleteCommentCore(h, { orgSlug: org.slug, commentId: c.id }),
    ).toEqual({
      ok: true,
      data: { deleted: true },
      tags: [postTag(post.id), boardTag(org.id)],
    });
    expect((await commentById(c.id)).deletedAt).not.toBeNull();
  });

  it("COMMENT-AC-08: any member edits an official reply; a non-member can't", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const writer = await makeUser();
    const c = await makeComment(org, post, writer, { isOfficial: true });
    const { h, user } = await signInAs("a@x.com");
    expect(
      await editCommentCore(h, {
        orgSlug: org.slug,
        commentId: c.id,
        body: "Edited",
      }),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "forbidden" }),
      }),
    );
    await addMember(org, user);
    expect(
      (
        await editCommentCore(h, {
          orgSlug: org.slug,
          commentId: c.id,
          body: "Edited",
        })
      ).ok,
    ).toBe(true);
  });

  it("COMMENT-EC-06: a banned author can't edit or delete their comment", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    await ban(org, user);
    const failed = {
      ok: false,
      error: { code: "forbidden", message: "You can't comment on this board." },
      tags: [],
    };
    expect(
      await editCommentCore(h, {
        orgSlug: org.slug,
        commentId: c.id,
        body: "Edited",
      }),
    ).toEqual(failed);
    expect(
      await deleteCommentCore(h, { orgSlug: org.slug, commentId: c.id }),
    ).toEqual(failed);
  });

  it("an unknown or another org's comment id is not found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const post = await makePost(other, await makeUser());
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(other, post, user);
    for (const commentId of [c.id, "nope"]) {
      expect(
        await deleteCommentCore(h, { orgSlug: org.slug, commentId }),
      ).toEqual(
        expect.objectContaining({
          ok: false,
          error: expect.objectContaining({ code: "not_found" }),
        }),
      );
    }
  });
});

describe("editCommentCore rate limit (shares the comment bucket)", () => {
  it("COMMENT-EC-07: editing a comment consumes the comment rate limit (20 per 10 minutes, shared with commenting)", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    const edit = (n: number) =>
      editCommentCore(h, { orgSlug: org.slug, commentId: c.id, body: `E${n}` });
    for (let n = 1; n <= 20; n++) expect((await edit(n)).ok).toBe(true);

    expect(await edit(21)).toEqual(
      expect.objectContaining({
        ok: false,
        error: {
          code: "rate_limited",
          message: "You're commenting too fast. Try again in a few minutes.",
        },
      }),
    );
    // Same per-user bucket: a new comment is now limited too.
    expect(
      await createCommentCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        body: "Another",
        idempotencyKey: key(9),
        official: false,
      }),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "rate_limited" }),
      }),
    );
  });

  it("COMMENT-EC-07: editing a comment fails open when the limiter is unavailable", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const post = await makePost(org, await makeUser(), { commentCount: 1 });
    const { h, user } = await signInAs("a@x.com");
    const c = await makeComment(org, post, user);
    setRateLimiterForTests({
      limit: async () => {
        throw new Error("limiter down");
      },
    });
    const res = await editCommentCore(h, {
      orgSlug: org.slug,
      commentId: c.id,
      body: "Edited",
    });
    expect(res.ok).toBe(true);
  });
});
