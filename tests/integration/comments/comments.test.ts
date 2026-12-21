import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  comments,
  endUserProfiles,
  postSubscriptions,
  posts,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { createComment } from "@/server/comments/create";
import { deleteComment } from "@/server/comments/delete";
import { editComment } from "@/server/comments/edit";
import { listCommentsForPost } from "@/server/comments/read";
import { editPost } from "@/server/posts/edit";
import { setVote } from "@/server/votes/set-vote";
import { count } from "../helpers/db";
import {
  addMember,
  ban,
  makeComment,
  makeOrg,
  makePost,
  makeUser,
  reloadPost,
  stubModerate,
  subscribed,
  type TestOrg,
} from "../helpers/factories";

type U = Awaited<ReturnType<typeof makeUser>>;
const endUser = { isMember: false };
const team = { isMember: true };
const HELD = "Comments open once the post is approved.";

function comment(
  org: TestOrg,
  user: U,
  publicId: string,
  opts: {
    body?: string;
    official?: boolean;
    key?: string;
    viewer?: { isMember: boolean };
    state?: "published" | "pending";
  } = {},
) {
  const moderate = stubModerate(opts.state ?? "published");
  return createComment(
    org.orgId,
    user,
    publicId,
    {
      body: opts.body ?? "Me too",
      idempotencyKey: opts.key ?? crypto.randomUUID(),
      official: opts.official ?? false,
    },
    opts.viewer ?? endUser,
    { moderate },
  ).then((r) => ({ ...r, moderate }));
}

describe("comments", () => {
  it("COMMENT-AC-01: published comments oldest first with display names", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const ann = await makeUser({ name: "Ann" });
    const bob = await makeUser({ name: "Bob" });
    const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m));
    await makeComment(org, post, bob, { body: "second", createdAt: t(2) });
    await makeComment(org, post, ann, { body: "first", createdAt: t(1) });
    await makeComment(org, post, null, { body: "third", createdAt: t(3) });
    await db.insert(endUserProfiles).values({
      organizationId: org.id,
      userId: bob.id,
      nameModerationState: "pending",
    });

    const list = await listCommentsForPost(org.orgId, post.id, null);
    expect(list.map((c) => [c.body, c.authorName])).toEqual([
      ["first", "Ann"],
      ["second", "Anonymous user"],
      ["third", "Deleted user"],
    ]);
  });

  it("COMMENT-AC-02: create inserts the comment, subscribes, creates the profile and counts it", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();

    const r = await comment(org, user, post.publicId, { body: "  Me too  " });

    expect(r.created).toBe(true);
    expect(r.profileCreated).toBe(true);
    // D8: the named user's new pending profile carries its re-check.
    expect(r.profileRecheck).toMatchObject({
      targetType: "profile",
      targetId: r.profileId,
    });
    expect(r.recheck).toBe(false);
    expect(r.comment).toMatchObject({
      organizationId: org.id,
      postId: post.id,
      authorId: user.id,
      body: "Me too",
      isOfficial: false,
      moderationState: "published",
    });
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
    expect(r.moderate.mock.calls[0][1]).toMatchObject({
      kind: "comment",
      targetId: r.comment.id,
      text: "Me too",
      version: String(r.comment.updatedAt.getTime()),
    });
    expect(await subscribed(post, user)).toBe(true);
    const [profile] = await db.select().from(endUserProfiles);
    expect(r.profileId).toBe(profile.id);
    const after = await reloadPost(post.id);
    expect(after.commentCount).toBe(1);
    // Counter updates never touch the content version.
    expect(after.updatedAt).toEqual(post.updatedAt);
  });

  it("COMMENT-AC-02: a pending comment is not counted", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const r = await comment(org, user, post.publicId, { state: "pending" });
    expect(r.comment.moderationState).toBe("pending");
    expect((await reloadPost(post.id)).commentCount).toBe(0);
  });

  it("COMMENT-AC-02: commenting re-subscribes after an earlier unsubscribe", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    await comment(org, user, post.publicId);
    await db.delete(postSubscriptions);
    await comment(org, user, post.publicId);
    expect(await subscribed(post, user)).toBe(true);
  });

  it("COMMENT-AC-03: official replies are pinned above others, oldest first", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const member = await makeUser({ name: "Team" });
    await addMember(org, member);
    const user = await makeUser({ name: "Ann" });

    await comment(org, user, post.publicId, { body: "u1" });
    const o1 = await comment(org, member, post.publicId, {
      body: "o1",
      official: true,
      viewer: team,
    });
    await comment(org, user, post.publicId, { body: "u2" });
    await comment(org, member, post.publicId, {
      body: "o2",
      official: true,
      viewer: team,
    });

    expect(o1.comment.isOfficial).toBe(true);
    expect(o1.moderate.mock.calls[0][1].kind).toBe("official");
    const list = await listCommentsForPost(org.orgId, post.id, null);
    expect(list.map((c) => c.body)).toEqual(["o1", "o2", "u1", "u2"]);
    expect(list.map((c) => c.isOfficial)).toEqual([true, true, false, false]);
  });

  it("COMMENT-AC-04: the author's edit re-moderates with the new version", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const { comment: c } = await comment(org, user, post.publicId);
    const moderate = stubModerate("pending");

    const r = await editComment(org.orgId, user, c.id, "Edited", endUser, {
      moderate,
    });

    expect(r.comment).toMatchObject({
      body: "Edited",
      moderationState: "pending",
    });
    expect(moderate.mock.calls[0][1]).toMatchObject({
      kind: "comment",
      targetId: c.id,
      text: "Edited",
      version: String(r.comment.updatedAt.getTime()),
    });
    // Published → pending leaves the counted set.
    expect((await reloadPost(post.id)).commentCount).toBe(0);
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
  });

  it("COMMENT-AC-04: someone else can't edit or delete the comment", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const other = await makeUser();
    const member = await makeUser();
    await addMember(org, member, "owner");
    const { comment: c } = await comment(org, user, post.publicId);
    for (const [u, v] of [
      [other, endUser],
      [member, team],
    ] as const) {
      await expect(
        editComment(org.orgId, u, c.id, "x", v, { moderate: stubModerate() }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(deleteComment(org.orgId, u, c.id, v)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
    }
  });

  it("COMMENT-AC-05: delete sets deleted_at, shows [deleted] and decrements comment_count", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const { comment: c } = await comment(org, user, post.publicId);

    const r = await deleteComment(org.orgId, user, c.id, endUser);

    expect(r.changed).toBe(true);
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
    const [row] = await db.select().from(comments).where(eq(comments.id, c.id));
    expect(row.deletedAt).toBeInstanceOf(Date);
    expect((await reloadPost(post.id)).commentCount).toBe(0);
    const [shown] = await listCommentsForPost(org.orgId, post.id, null);
    expect(shown).toMatchObject({ id: c.id, body: "[deleted]", deleted: true });
  });

  it("COMMENT-AC-06: a commenter stays subscribed after unvoting", async () => {
    // Covered from the vote side in VOTE-AC-06; here: commenting keeps the
    // subscription the vote created.
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    await setVote(org.orgId, user, post.publicId, true);
    await comment(org, user, post.publicId);
    await setVote(org.orgId, user, post.publicId, false);
    expect(await subscribed(post, user)).toBe(true);
  });

  it("COMMENT-AC-08: any member edits or deletes an official reply without re-moderation", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const m1 = await makeUser();
    const m2 = await makeUser();
    await addMember(org, m1);
    await addMember(org, m2, "admin");
    const { comment: c } = await comment(org, m1, post.publicId, {
      official: true,
      viewer: team,
    });
    const moderate = stubModerate("pending");

    const r = await editComment(org.orgId, m2, c.id, "Planned!", team, {
      moderate,
    });
    expect(r.comment).toMatchObject({
      body: "Planned!",
      moderationState: "published",
    });
    expect(moderate).not.toHaveBeenCalled();

    await deleteComment(org.orgId, m2, c.id, team);
    const [shown] = await listCommentsForPost(org.orgId, post.id, null);
    expect(shown.body).toBe("[deleted]");
    expect((await reloadPost(post.id)).commentCount).toBe(0);
  });

  it("COMMENT-AC-08: a non-member can't edit or delete an official reply", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const m1 = await makeUser();
    await addMember(org, m1);
    const user = await makeUser();
    const c = await makeComment(org, post, m1, { isOfficial: true });
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deleteComment(org.orgId, user, c.id, endUser),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("COMMENT-EC-01: a pending comment is visible to its author and members only", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const author = await makeUser();
    const stranger = await makeUser();
    const member = await makeUser();
    await addMember(org, member);
    const c = await makeComment(org, post, author, {
      moderationState: "pending",
    });

    const ids = async (v: { userId: string; isMember: boolean } | null) =>
      (await listCommentsForPost(org.orgId, post.id, v)).map((x) => x.id);
    expect(await ids(null)).toEqual([]);
    expect(await ids({ userId: stranger.id, isMember: false })).toEqual([]);
    expect(await ids({ userId: author.id, isMember: false })).toEqual([c.id]);
    expect(await ids({ userId: member.id, isMember: true })).toEqual([c.id]);
  });

  it("COMMENT-EC-03: a merged post rejects create, edit and delete", async () => {
    const org = await makeOrg();
    const target = await makePost(org, null);
    const post = await makePost(org, null);
    const user = await makeUser();
    const { comment: c } = await comment(org, user, post.publicId);
    await db
      .update(posts)
      .set({ status: "merged", mergedIntoId: target.id })
      .where(eq(posts.id, post.id));

    await expect(comment(org, user, post.publicId)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deleteComment(org.orgId, user, c.id, endUser),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("COMMENT-EC-04: closed and shipped posts stay open for comments", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    for (const status of ["closed", "shipped"] as const) {
      const post = await makePost(org, null, { status });
      const { comment: c } = await comment(org, user, post.publicId);
      const stored = async () => {
        const [row] = await db
          .select()
          .from(comments)
          .where(eq(comments.id, c.id));
        return row;
      };
      expect(await stored()).toMatchObject({
        postId: post.id,
        authorId: user.id,
        deletedAt: null,
      });

      await editComment(org.orgId, user, c.id, "Edited", endUser, {
        moderate: stubModerate(),
      });
      expect((await stored())?.body).toBe("Edited");

      await deleteComment(org.orgId, user, c.id, endUser);
      expect((await stored())?.deletedAt).toBeInstanceOf(Date);
    }
  });

  it("COMMENT-EC-05: a held post rejects comments (not found for strangers)", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const member = await makeUser();
    await addMember(org, member);
    const stranger = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });

    await expect(comment(org, stranger, post.publicId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(comment(org, author, post.publicId)).rejects.toEqual(
      new ForbiddenError(HELD),
    );
    await expect(
      comment(org, member, post.publicId, { viewer: team }),
    ).rejects.toEqual(new ForbiddenError(HELD));
    expect(await count(comments)).toBe(0);
  });

  it("COMMENT-EC-06: a banned user can't comment, edit or delete", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const { comment: c } = await comment(org, user, post.publicId);
    await ban(org, user);
    await expect(comment(org, user, post.publicId)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deleteComment(org.orgId, user, c.id, endUser),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("COMMENT-EC-08: a double submit with one key → one row; the retry returns it", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const key = crypto.randomUUID();
    const rs = await Promise.all([
      comment(org, user, post.publicId, { key }),
      comment(org, user, post.publicId, { key }),
    ]);
    expect(rs.map((r) => r.created).sort()).toEqual([false, true]);
    expect(rs[0].comment.id).toBe(rs[1].comment.id);
    expect(await count(comments)).toBe(1);
    expect((await reloadPost(post.id)).commentCount).toBe(1);
  });

  it("COMMENT-EC-09: a deleted author's comment shows Deleted user and nobody edits it as author", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const c = await makeComment(org, post, null);
    const [shown] = await listCommentsForPost(org.orgId, post.id, null);
    expect(shown.authorName).toBe("Deleted user");
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deleteComment(org.orgId, user, c.id, endUser),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("COMMENT-EC-10: a deleted comment can't be edited; deleting twice is a no-op", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    const { comment: c } = await comment(org, user, post.publicId);
    await deleteComment(org.orgId, user, c.id, endUser);

    const again = await deleteComment(org.orgId, user, c.id, endUser);
    expect(again.changed).toBe(false);
    expect((await reloadPost(post.id)).commentCount).toBe(0);
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("COMMENT-EC-11: a forged post id or another org's comment is not found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const user = await makeUser();
    const foreign = await makePost(other, null);
    await expect(comment(org, user, foreign.publicId)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(comment(org, user, "nope000000")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    const c = await makeComment(other, foreign, user);
    await expect(
      editComment(org.orgId, user, c.id, "x", endUser, {
        moderate: stubModerate(),
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deleteComment(org.orgId, user, c.id, endUser),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await listCommentsForPost(org.orgId, foreign.id, null)).toEqual([]);
  });

  it("COMMENT-EC-14: an official reply locks the post for its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const member = await makeUser();
    await addMember(org, member);
    const post = await makePost(org, author);
    await comment(org, member, post.publicId, { official: true, viewer: team });
    await expect(
      editPost(
        org.orgId,
        author,
        post.publicId,
        {
          title: "New title",
          body: "",
        },
        { moderate: stubModerate() },
      ),
    ).rejects.toEqual(new ForbiddenError("This idea can't be edited anymore."));
  });

  it("COMMENT-EC-15: official from a non-member is rejected", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const user = await makeUser();
    await expect(
      comment(org, user, post.publicId, { official: true }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await count(comments)).toBe(0);
  });
});
