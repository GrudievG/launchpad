import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  boards,
  comments,
  endUserProfiles,
  member,
  postSubscriptions,
  posts,
  user,
  votes,
  type NewPost,
  type Org,
} from "@/server/db/schema";
import { createOrgRow, createUser } from "../helpers/db";

const UNIQUE_VIOLATION = { cause: { code: "23505" } };
const FK_VIOLATION = { cause: { code: "23503" } };
const CHECK_VIOLATION = { cause: { code: "23514" } };

async function createBoard(org: Org) {
  const [board] = await db
    .insert(boards)
    .values({ organizationId: org.id, name: "Feedback", slug: "feedback" })
    .returning();
  return board;
}

async function createPost(
  org: Org,
  boardId: string,
  overrides: Partial<NewPost> = {},
) {
  const [post] = await db
    .insert(posts)
    .values({
      organizationId: org.id,
      boardId,
      title: "Dark mode",
      moderationState: "published",
      ...overrides,
    })
    .returning();
  return post;
}

async function boardFixture() {
  const org = await createOrgRow({ slug: "acme" });
  const board = await createBoard(org);
  return { org, board };
}

describe("database schema", () => {
  it("ORG-AC-03: a new organization row defaults to moderation auto, empty blocklist, not demo", async () => {
    const o = await createOrgRow({ slug: "acme" });
    expect(o).toMatchObject({
      moderationMode: "auto",
      wordBlocklist: [],
      isDemo: false,
    });
  });

  it("ORG-EC-04: organization slug is unique at the database level", async () => {
    await createOrgRow({ slug: "acme" });
    await expect(createOrgRow({ slug: "acme" })).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
  });

  it("member is unique per (organization, user)", async () => {
    const u = await createUser();
    const o = await createOrgRow({ slug: "acme", ownerId: u.id });
    await expect(
      db
        .insert(member)
        .values({ organizationId: o.id, userId: u.id, role: "member" }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });
});

describe("M1.2 schema: posts", () => {
  it("POST-EC-01: unique (author_id, idempotency_key) rejects a second post with the same key", async () => {
    const { org, board } = await boardFixture();
    const u = await createUser();
    await createPost(org, board.id, { authorId: u.id, idempotencyKey: "k1" });
    await expect(
      createPost(org, board.id, { authorId: u.id, idempotencyKey: "k1" }),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it("posts check: status merged ⇔ merged_into_id set", async () => {
    const { org, board } = await boardFixture();
    const target = await createPost(org, board.id);
    await expect(
      createPost(org, board.id, { status: "merged" }),
    ).rejects.toMatchObject(CHECK_VIOLATION);
    await expect(
      createPost(org, board.id, { status: "open", mergedIntoId: target.id }),
    ).rejects.toMatchObject(CHECK_VIOLATION);
    const merged = await createPost(org, board.id, {
      status: "merged",
      mergedIntoId: target.id,
    });
    expect(merged.mergedIntoId).toBe(target.id);
  });

  it("VOTE-EC-02: vote_count < 0 is rejected by the check", async () => {
    const { org, board } = await boardFixture();
    const post = await createPost(org, board.id);
    await expect(
      db.update(posts).set({ voteCount: -1 }).where(eq(posts.id, post.id)),
    ).rejects.toMatchObject(CHECK_VIOLATION);
  });
});

describe("M1.2 schema: votes", () => {
  it("VOTE-EC-01: unique (post_id, user_id) rejects a duplicate vote", async () => {
    const { org, board } = await boardFixture();
    const post = await createPost(org, board.id);
    const u = await createUser();
    const vote = { organizationId: org.id, postId: post.id, userId: u.id };
    await db.insert(votes).values(vote);
    await expect(db.insert(votes).values(vote)).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
  });

  it("VOTE-EC-03: two votes with user_id NULL on one post are allowed", async () => {
    const { org, board } = await boardFixture();
    const post = await createPost(org, board.id);
    const vote = { organizationId: org.id, postId: post.id, userId: null };
    await db.insert(votes).values([vote, vote]);
    const rows = await db.select().from(votes).where(eq(votes.postId, post.id));
    expect(rows).toHaveLength(2);
  });

  it("VOTE-EC-08: a vote whose organization_id differs from its post's is rejected by the composite FK", async () => {
    const { org, board } = await boardFixture();
    const other = await createOrgRow({ slug: "other" });
    const post = await createPost(org, board.id);
    const u = await createUser();
    await expect(
      db
        .insert(votes)
        .values({ organizationId: other.id, postId: post.id, userId: u.id }),
    ).rejects.toMatchObject(FK_VIOLATION);
  });
});

describe("M1.2 schema: comments", () => {
  it("COMMENT-EC-11: a comment whose organization_id differs from its post's is rejected by the composite FK", async () => {
    const { org, board } = await boardFixture();
    const other = await createOrgRow({ slug: "other" });
    const post = await createPost(org, board.id);
    const u = await createUser();
    await expect(
      db.insert(comments).values({
        organizationId: other.id,
        postId: post.id,
        authorId: u.id,
        body: "Me too",
        moderationState: "published",
      }),
    ).rejects.toMatchObject(FK_VIOLATION);
  });

  it("COMMENT-EC-08: unique (author_id, idempotency_key) on comments", async () => {
    const { org, board } = await boardFixture();
    const post = await createPost(org, board.id);
    const u = await createUser();
    const comment = {
      organizationId: org.id,
      postId: post.id,
      authorId: u.id,
      body: "Me too",
      moderationState: "published" as const,
      idempotencyKey: "c1",
    };
    await db.insert(comments).values(comment);
    await expect(db.insert(comments).values(comment)).rejects.toMatchObject(
      UNIQUE_VIOLATION,
    );
  });
});

describe("M1.2 schema: users and profiles", () => {
  it("deleting a user sets posts.author_id, comments.author_id and votes.user_id to NULL and deletes their profiles and subscriptions", async () => {
    const { org, board } = await boardFixture();
    const u = await createUser();
    const post = await createPost(org, board.id, { authorId: u.id });
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: post.id, userId: u.id });
    await db.insert(comments).values({
      organizationId: org.id,
      postId: post.id,
      authorId: u.id,
      body: "Me too",
      moderationState: "published",
    });
    await db
      .insert(postSubscriptions)
      .values({ organizationId: org.id, postId: post.id, userId: u.id });
    await db
      .insert(endUserProfiles)
      .values({ organizationId: org.id, userId: u.id });

    await db.delete(user).where(eq(user.id, u.id));

    const [p] = await db.select().from(posts).where(eq(posts.id, post.id));
    expect(p.authorId).toBeNull();
    const cs = await db.select().from(comments);
    expect(cs).toHaveLength(1);
    expect(cs[0].authorId).toBeNull();
    const vs = await db.select().from(votes);
    expect(vs).toHaveLength(1);
    expect(vs[0].userId).toBeNull();
    expect(await db.select().from(endUserProfiles)).toHaveLength(0);
    expect(await db.select().from(postSubscriptions)).toHaveLength(0);
  });

  it("end_user_profiles unique (organization_id, user_id)", async () => {
    const org = await createOrgRow({ slug: "acme" });
    const u = await createUser();
    const profile = { organizationId: org.id, userId: u.id };
    const [created] = await db
      .insert(endUserProfiles)
      .values(profile)
      .returning();
    expect(created).toMatchObject({
      emailNotifications: true,
      nameModerationState: "published",
      bannedAt: null,
    });
    await expect(
      db.insert(endUserProfiles).values(profile),
    ).rejects.toMatchObject(UNIQUE_VIOLATION);
  });
});
