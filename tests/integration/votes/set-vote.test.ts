import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { endUserProfiles, postSubscriptions, votes } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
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
  subscribed,
  votesOf,
} from "../helpers/factories";

const CLOSED = "Voting is closed for this idea";

describe("setVote", () => {
  it("VOTE-AC-01: a vote creates the row and increments vote_count", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const voter = await makeUser();
    const post = await makePost(org, author);

    const r = await setVote(org.orgId, voter, post.publicId, true);

    expect(r).toMatchObject({ voted: true, voteCount: 2, changed: true });
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
    expect((await votesOf(post)).map((v) => v.userId).sort()).toEqual(
      [author.id, voter.id].sort(),
    );
    expect((await reloadPost(post.id)).voteCount).toBe(2);
  });

  it("VOTE-AC-01: a vote never touches updated_at (the content version)", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);
    expect((await reloadPost(post.id)).updatedAt).toEqual(post.updatedAt);
  });

  it("VOTE-AC-02: an unvote deletes the row and decrements vote_count", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);

    const r = await setVote(org.orgId, voter, post.publicId, false);

    expect(r).toMatchObject({ voted: false, voteCount: 0, changed: true });
    expect(await votesOf(post)).toEqual([]);
    expect((await reloadPost(post.id)).voteCount).toBe(0);
  });

  it("VOTE-EC-01: five concurrent votes from one user count once", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);

    const rs = await Promise.all(
      Array.from({ length: 5 }, () =>
        setVote(org.orgId, voter, post.publicId, true),
      ),
    );

    expect(rs.filter((r) => r.changed)).toHaveLength(1);
    expect(rs.every((r) => r.voted && r.voteCount === 1)).toBe(true);
    expect((await reloadPost(post.id)).voteCount).toBe(1);
    expect(await votesOf(post)).toHaveLength(1);
    expect(await count(endUserProfiles)).toBe(1);
  });

  it("VOTE-EC-02: an unvote without a vote is a no-op", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null, { voteCount: 3 });
    const r = await setVote(org.orgId, voter, post.publicId, false);
    expect(r).toMatchObject({ voted: false, voteCount: 3, changed: false });
    expect((await reloadPost(post.id)).voteCount).toBe(3);
  });

  it("VOTE-EC-02: five concurrent unvotes never go below the true count", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const voter = await makeUser();
    const post = await makePost(org, author);
    await setVote(org.orgId, voter, post.publicId, true);

    const rs = await Promise.all(
      Array.from({ length: 5 }, () =>
        setVote(org.orgId, voter, post.publicId, false),
      ),
    );

    expect(rs.filter((r) => r.changed)).toHaveLength(1);
    expect((await reloadPost(post.id)).voteCount).toBe(1);
    expect(await votesOf(post)).toHaveLength(1);
  });

  it("VOTE-AC-05: voting subscribes the voter (idempotent)", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);
    await setVote(org.orgId, voter, post.publicId, true);
    expect(await subscribed(post, voter)).toBe(true);
    expect(await count(postSubscriptions)).toBe(1);
  });

  it("VOTE-EC-10: voting again after unsubscribing subscribes again", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);
    // Unsubscribe link removed the row.
    await db
      .delete(postSubscriptions)
      .where(
        and(
          eq(postSubscriptions.postId, post.id),
          eq(postSubscriptions.userId, voter.id),
        ),
      );
    await setVote(org.orgId, voter, post.publicId, false);
    await setVote(org.orgId, voter, post.publicId, true);
    expect(await subscribed(post, voter)).toBe(true);
  });

  it("VOTE-AC-06: unvoting removes the subscription", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);
    await setVote(org.orgId, voter, post.publicId, false);
    expect(await subscribed(post, voter)).toBe(false);
  });

  it("VOTE-AC-06: a commenter stays subscribed after unvoting", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null);
    await setVote(org.orgId, voter, post.publicId, true);
    await makeComment(org, post, voter);
    await setVote(org.orgId, voter, post.publicId, false);
    expect(await subscribed(post, voter)).toBe(true);
  });

  it("VOTE-AC-06: the author may unvote and stays subscribed", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author);
    const r = await setVote(org.orgId, author, post.publicId, false);
    expect(r).toMatchObject({ voted: false, voteCount: 0, changed: true });
    expect(await subscribed(post, author)).toBe(true);
  });

  it("VOTE-AC-07: the first vote in an org creates the profile lazily", async () => {
    const org = await makeOrg();
    const voter = await makeUser({ name: "" });
    const p1 = await makePost(org, null);
    const p2 = await makePost(org, null);

    const first = await setVote(org.orgId, voter, p1.publicId, true);
    const second = await setVote(org.orgId, voter, p2.publicId, true);

    expect(first.profileCreated).toBe(true);
    expect(second.profileCreated).toBe(false);
    expect(second.profileId).toBe(first.profileId);
    // An empty name needs no D8 re-check.
    expect(first.profileRecheck).toBeNull();
    expect(second.profileRecheck).toBeNull();
    const profiles = await db.select().from(endUserProfiles);
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({
      id: first.profileId,
      organizationId: org.id,
      userId: voter.id,
    });
  });

  it("VOTE-EC-12: a member votes on their own board and gets a profile", async () => {
    const org = await makeOrg();
    const team = await makeUser();
    await addMember(org, team, "owner");
    const post = await makePost(org, null);
    const r = await setVote(org.orgId, team, post.publicId, true);
    expect(r).toMatchObject({
      voted: true,
      voteCount: 1,
      profileCreated: true,
    });
  });

  it("VOTE-EC-03: anonymized votes count; VOTE-AC-08: the count equals vote_count", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, null, { voteCount: 2 });
    await db.insert(votes).values([
      { organizationId: org.id, postId: post.id, userId: null },
      { organizationId: org.id, postId: post.id, userId: null },
    ]);

    const r = await setVote(org.orgId, voter, post.publicId, true);

    expect(r.voteCount).toBe(3);
    expect(await votesOf(post)).toHaveLength(3);
    expect((await reloadPost(post.id)).voteCount).toBe(3);
  });

  it("VOTE-EC-04: closed, shipped and merged posts reject vote and unvote", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const target = await makePost(org, null);
    for (const status of ["closed", "shipped", "merged"] as const) {
      const post = await makePost(org, voter, {
        status,
        mergedIntoId: status === "merged" ? target.id : null,
      });
      for (const voted of [true, false])
        await expect(
          setVote(org.orgId, voter, post.publicId, voted),
        ).rejects.toEqual(new ForbiddenError(CLOSED, { status }));
      // Existing votes stay.
      expect((await reloadPost(post.id)).voteCount).toBe(1);
    }
  });

  it("VOTE-EC-05: a banned user can't vote or unvote", async () => {
    const org = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(org, voter);
    await ban(org, voter);
    for (const voted of [true, false])
      await expect(
        setVote(org.orgId, voter, post.publicId, voted),
      ).rejects.toEqual(new ForbiddenError("You can't vote on this board"));
    expect((await reloadPost(post.id)).voteCount).toBe(1);
  });

  it("VOTE-EC-07: a held post is not found for a stranger and closed for its author and members", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const team = await makeUser();
    const stranger = await makeUser();
    await addMember(org, team);
    const post = await makePost(org, author, { moderationState: "pending" });

    await expect(
      setVote(org.orgId, stranger, post.publicId, true),
    ).rejects.toBeInstanceOf(NotFoundError);
    for (const u of [author, team])
      for (const voted of [true, false])
        await expect(
          setVote(org.orgId, u, post.publicId, voted),
        ).rejects.toEqual(new ForbiddenError("Voting opens once approved"));
    // The author's own auto-vote exists from creation.
    expect((await reloadPost(post.id)).voteCount).toBe(1);
  });

  it("VOTE-EC-08: another org's public_id is not found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const voter = await makeUser();
    const post = await makePost(other, null);
    await expect(
      setVote(org.orgId, voter, post.publicId, true),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await count(votes)).toBe(0);
  });

  it("VOTE-EC-11: voting in the demo org works", async () => {
    const org = await makeOrg({ isDemo: true });
    const voter = await makeUser();
    const post = await makePost(org, null);
    const r = await setVote(org.orgId, voter, post.publicId, true);
    expect(r).toMatchObject({ voted: true, voteCount: 1 });
  });
});
