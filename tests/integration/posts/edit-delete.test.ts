import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  comments,
  moderationChecks,
  postSubscriptions,
  posts,
  votes,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { createPost } from "@/server/posts/create";
import { deletePost } from "@/server/posts/delete";
import { editPost } from "@/server/posts/edit";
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
  type TestOrg,
} from "../helpers/factories";

const LOCKED = "This idea can't be edited anymore.";
const TEAM_ONLY = "Only the team can remove this idea now.";

async function newPost(
  org: TestOrg,
  user: Awaited<ReturnType<typeof makeUser>>,
) {
  const r = await createPost({ moderate: stubModerate() }, org.orgId, user, {
    title: "Dark mode",
    body: "Please",
    idempotencyKey: crypto.randomUUID(),
  });
  return r.post;
}

async function checkRow(org: TestOrg, type: "post" | "comment", id: string) {
  await db.insert(moderationChecks).values({
    organizationId: org.id,
    targetType: type,
    targetId: id,
    provider: "rules",
    decision: "publish",
  });
}

const edit = { title: "Dark mode v2", body: "Now with details" };

describe("editPost and deletePost", () => {
  it("POST-AC-07: the author edits; the post is re-moderated with the new version", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await newPost(org, author);
    const moderate = stubModerate("pending");

    const r = await editPost(
      { moderate },
      org.orgId,
      author,
      post.publicId,
      edit,
    );

    expect(r.post).toMatchObject({ ...edit, moderationState: "pending" });
    expect(r.post.updatedAt.getTime()).toBeGreaterThan(
      post.updatedAt.getTime(),
    );
    expect(moderate).toHaveBeenCalledOnce();
    expect(moderate.mock.calls[0][1]).toMatchObject({
      kind: "post",
      targetId: post.id,
      text: "Dark mode v2\n\nNow with details",
      version: String(r.post.updatedAt.getTime()),
    });
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
  });

  it("POST-AC-07: a held post is editable by its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    const r = await editPost(
      { moderate: stubModerate() },
      org.orgId,
      author,
      post.publicId,
      edit,
    );
    expect(r.post.moderationState).toBe("published");
  });

  it("POST-AC-07: someone else can't edit the post", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const other = await makeUser();
    const post = await makePost(org, author);
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        other,
        post.publicId,
        edit,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("POST-AC-08: a non-open status locks the post for its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { status: "planned" });
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        author,
        post.publicId,
        edit,
      ),
    ).rejects.toEqual(new ForbiddenError(LOCKED));
  });

  it("POST-AC-08: an official reply locks the post for its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const team = await makeUser();
    await addMember(org, team);
    const post = await makePost(org, author);
    await makeComment(org, post, team, { isOfficial: true });
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        author,
        post.publicId,
        edit,
      ),
    ).rejects.toEqual(new ForbiddenError(LOCKED));
  });

  it("POST-EC-14: a status change committed while the edit waits on the row lock rejects the edit", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author);
    const moderate = stubModerate();

    let editing!: Promise<unknown>;
    await db.transaction(async (tx) => {
      // The admin's status change holds the row lock …
      await tx
        .update(posts)
        .set({ status: "planned" })
        .where(eq(posts.id, post.id));
      // … while the author's edit starts and blocks on lockForUpdate.
      editing = editPost({ moderate }, org.orgId, author, post.publicId, edit);
      editing.catch(() => {});
      await new Promise((r) => setTimeout(r, 100));
    });

    await expect(editing).rejects.toEqual(new ForbiddenError(LOCKED));
    expect(moderate).not.toHaveBeenCalled();
    expect((await reloadPost(post.id)).title).toBe("An idea");
  });

  it("POST-EC-16: a banned author can't edit or delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author);
    await ban(org, author);
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        author,
        post.publicId,
        edit,
      ),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      deletePost(org.orgId, author, post.publicId),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("POST-AC-09: the sole voter deletes: post, votes, subscriptions, own comments and their checks are gone", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await newPost(org, author);
    const own = await makeComment(org, post, author);
    await checkRow(org, "post", post.id);
    await checkRow(org, "comment", own.id);
    // An unrelated check row of another post stays.
    const keep = await makePost(org, null);
    await checkRow(org, "post", keep.id);

    const r = await deletePost(org.orgId, author, post.publicId);

    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
    expect(await reloadPost(post.id)).toBeUndefined();
    expect(await count(votes)).toBe(0);
    expect(await count(postSubscriptions)).toBe(0);
    expect(await count(comments)).toBe(0);
    const left = await db.select().from(moderationChecks);
    expect(left.map((c) => c.targetId)).toEqual([keep.id]);
  });

  it("MOD-EC-13: the post's moderation_checks are deleted in the same transaction", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    await checkRow(org, "post", post.id);
    await checkRow(org, "post", post.id);
    await deletePost(org.orgId, author, post.publicId);
    expect(await count(moderationChecks)).toBe(0);
  });

  it("POST-EC-06: another voter blocks the author's delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const voter = await makeUser();
    const post = await makePost(org, author, { voteCount: 2 });
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: post.id, userId: voter.id });
    await expect(deletePost(org.orgId, author, post.publicId)).rejects.toEqual(
      new ForbiddenError(TEAM_ONLY),
    );
    expect(await reloadPost(post.id)).toBeDefined();
  });

  it("POST-EC-06: an anonymized vote counts as another voter", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { voteCount: 2 });
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: post.id, userId: null });
    await expect(
      deletePost(org.orgId, author, post.publicId),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("POST-EC-19: another user's comment blocks the delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const other = await makeUser();
    const post = await makePost(org, author);
    await makeComment(org, post, other);
    await expect(deletePost(org.orgId, author, post.publicId)).rejects.toEqual(
      new ForbiddenError(TEAM_ONLY),
    );
  });

  it("POST-EC-19: an official reply blocks the delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const team = await makeUser();
    await addMember(org, team);
    const post = await makePost(org, author);
    await makeComment(org, post, team, { isOfficial: true });
    await expect(deletePost(org.orgId, author, post.publicId)).rejects.toEqual(
      new ForbiddenError(TEAM_ONLY),
    );
  });

  it("POST-EC-19: a deleted account's comment still blocks the delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author);
    await makeComment(org, post, null);
    await expect(deletePost(org.orgId, author, post.publicId)).rejects.toEqual(
      new ForbiddenError(TEAM_ONLY),
    );
  });

  it("POST-EC-11: a post whose author was deleted can't be edited or deleted by anyone", async () => {
    const org = await makeOrg();
    const someone = await makeUser();
    const team = await makeUser();
    await addMember(org, team, "owner");
    const post = await makePost(org, null);
    for (const u of [someone, team]) {
      await expect(
        editPost(
          { moderate: stubModerate() },
          org.orgId,
          u,
          post.publicId,
          edit,
        ),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        deletePost(org.orgId, u, post.publicId),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
  });

  it("POST-EC-10: another org's public_id is not found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const author = await makeUser();
    const post = await makePost(other, author);
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        author,
        post.publicId,
        edit,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deletePost(org.orgId, author, post.publicId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("POST-EC-04: a held post is not found for a stranger's edit or delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const stranger = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    await expect(
      editPost(
        { moderate: stubModerate() },
        org.orgId,
        stranger,
        post.publicId,
        edit,
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      deletePost(org.orgId, stranger, post.publicId),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("POST-AC-09: a held post can be deleted by its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    await deletePost(org.orgId, author, post.publicId);
    expect(await reloadPost(post.id)).toBeUndefined();
  });
});
