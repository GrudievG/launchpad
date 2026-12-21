import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { votes } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { recount } from "@/server/votes/recount";
import {
  makeOrg,
  makePost,
  makeUser,
  reloadPost,
  votesOf,
} from "../helpers/factories";

/** Resolves once another backend waits on a lock (polls pg_stat_activity). */
async function someoneWaitsOnALock(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const { rows } = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`);
    if (rows[0].n > 0) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("no backend waited on a lock");
}

describe("recount", () => {
  it("VOTE-AC-11: recount fixes drift (incl. anonymized votes), is idempotent and scoped to one org", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const author = await makeUser();
    const ok = await makePost(org, author); // 1 vote, vote_count 1
    const drifted = await makePost(org, author, { voteCount: 9 });
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: drifted.id, userId: null });
    const empty = await makePost(org, null, { voteCount: 4 });
    const otherDrifted = await makePost(other, null, { voteCount: 5 });

    expect(await recount(org.orgId)).toBe(2);
    expect((await reloadPost(ok.id)).voteCount).toBe(1);
    expect((await reloadPost(drifted.id)).voteCount).toBe(2);
    expect((await reloadPost(empty.id)).voteCount).toBe(0);
    // Other org untouched.
    expect((await reloadPost(otherDrifted.id)).voteCount).toBe(5);
    // updated_at (content version) untouched.
    expect((await reloadPost(drifted.id)).updatedAt).toEqual(drifted.updatedAt);

    expect(await recount(org.orgId)).toBe(0);
  });

  it("VOTE-AC-11: recount locks posts so a concurrent vote is not lost", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const voter = await makeUser();
    // 1 vote but vote_count drifted to 5: recount has a row to fix, so
    // without the lock its update waits on the vote's row lock and then
    // writes the count of its own (pre-vote) snapshot.
    const post = await makePost(org, author, { voteCount: 5 });
    const t = tenant(org.orgId);

    // A vote in flight: post locked, vote inserted, count incremented, not
    // yet committed.
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let voted!: () => void;
    const inFlight = new Promise<void>((r) => (voted = r));
    const vote = db.transaction(async (tx) => {
      await t.posts.lockForUpdate({ id: post.id }, tx);
      await t.votes.insert(post.id, voter.id, tx);
      await t.posts.addVotes(post.id, 1, tx);
      voted();
      await gate;
    });
    await inFlight;

    const fixed = recount(org.orgId);
    await someoneWaitsOnALock(); // recount is blocked by the vote
    release();
    await vote;
    await fixed;

    expect(await votesOf(post)).toHaveLength(2);
    expect((await reloadPost(post.id)).voteCount).toBe(2);
  });
});
