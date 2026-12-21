import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import {
  endUserProfiles,
  postSubscriptions,
  posts,
  votes,
} from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { createPost } from "@/server/posts/create";
import { count } from "../helpers/db";
import { ban, makeOrg, makeUser, stubModerate } from "../helpers/factories";

const input = (key = crypto.randomUUID()) => ({
  title: "Dark mode",
  body: "Please add it",
  idempotencyKey: key,
});

describe("createPost", () => {
  it("POST-AC-04: one transaction creates the post, author vote, subscription and profile", async () => {
    const org = await makeOrg();
    const user = await makeUser({ name: "Ann" });
    const moderate = stubModerate();

    const r = await createPost(org.orgId, user, input(), { moderate });

    expect(r.created).toBe(true);
    expect(r.recheck).toBe(false);
    expect(r.profileCreated).toBe(true);
    expect(r.post).toMatchObject({
      organizationId: org.id,
      boardId: org.board.id,
      authorId: user.id,
      title: "Dark mode",
      body: "Please add it",
      status: "open",
      moderationState: "published",
      voteCount: 1,
    });
    expect(r.post.publicId).toMatch(/^[0-9A-Za-z]{10}$/);
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${r.post.id}`].sort(),
    );

    const vs = await db.select().from(votes).where(eq(votes.postId, r.post.id));
    expect(vs.map((v) => v.userId)).toEqual([user.id]);
    expect(await count(postSubscriptions)).toBe(1);
    const [profile] = await db.select().from(endUserProfiles);
    expect(profile).toMatchObject({ organizationId: org.id, userId: user.id });
    expect(r.profileId).toBe(profile.id);
    // D8: the new pending profile's re-check is forwarded for after commit.
    expect(r.profileRecheck).toMatchObject({
      organizationId: org.id,
      targetType: "profile",
      targetId: profile.id,
    });

    expect(moderate).toHaveBeenCalledOnce();
    expect(moderate.mock.calls[0][1]).toEqual({
      orgId: org.id,
      kind: "post",
      targetId: r.post.id,
      text: "Dark mode\n\nPlease add it",
      version: String(r.post.updatedAt.getTime()),
      user: { id: user.id, createdAt: user.createdAt },
    });
  });

  it("POST-AC-04: a failure inside the transaction leaves nothing behind", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const moderate = stubModerate();
    moderate.mockRejectedValueOnce(new Error("boom"));

    await expect(
      createPost(org.orgId, user, input(), { moderate }),
    ).rejects.toThrow("boom");
    expect(await count(posts)).toBe(0);
    expect(await count(votes)).toBe(0);
    expect(await count(postSubscriptions)).toBe(0);
    expect(await count(endUserProfiles)).toBe(0);
  });

  it("POST-AC-04: moderation decides moderation_state (pending + recheck passed through)", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const moderate = stubModerate();
    moderate.mockResolvedValueOnce({ state: "pending", recheck: true });

    const r = await createPost(org.orgId, user, input(), { moderate });
    expect(r.post.moderationState).toBe("pending");
    expect(r.recheck).toBe(true);
  });

  it("VOTE-AC-04: the post starts with the author's vote and vote_count 1", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const r = await createPost(org.orgId, user, input(), {
      moderate: stubModerate(),
    });
    const [row] = await db.select().from(posts).where(eq(posts.id, r.post.id));
    expect(row.voteCount).toBe(1);
    expect(await count(votes)).toBe(1);
  });

  it("POST-EC-01: the same key twice → one post; the retry returns it with created false", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const moderate = stubModerate();
    const key = crypto.randomUUID();

    const first = await createPost(org.orgId, user, input(key), { moderate });
    const second = await createPost(org.orgId, user, input(key), { moderate });

    expect(second.created).toBe(false);
    expect(second.profileCreated).toBe(false);
    expect(second.post.id).toBe(first.post.id);
    expect(await count(posts)).toBe(1);
    expect(await count(votes)).toBe(1);
    expect(moderate).toHaveBeenCalledOnce();
  });

  it("POST-EC-01: two concurrent creates with one key → one post", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const moderate = stubModerate();
    const key = crypto.randomUUID();

    const results = await Promise.all([
      createPost(org.orgId, user, input(key), { moderate }),
      createPost(org.orgId, user, input(key), { moderate }),
    ]);

    expect(results.map((r) => r.created).sort()).toEqual([false, true]);
    expect(results[0].post.id).toBe(results[1].post.id);
    expect(await count(posts)).toBe(1);
    expect(await count(votes)).toBe(1);
    const [row] = await db.select().from(posts);
    expect(row.voteCount).toBe(1);
  });

  it("POST-EC-07: a banned user can't post", async () => {
    const org = await makeOrg({ slug: "acme" });
    const user = await makeUser();
    await ban(org, user);
    await expect(
      createPost(org.orgId, user, input(), { moderate: stubModerate() }),
    ).rejects.toEqual(
      new ForbiddenError(
        "You can't post on the acme board. Your draft stays in this browser.",
      ),
    );
    expect(await count(posts)).toBe(0);
  });
});
