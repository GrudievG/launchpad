import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { votes } from "@/server/db/schema";
import { recount } from "@/server/votes/recount";
import { makeOrg, makePost, makeUser, reloadPost } from "../helpers/factories";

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
});
