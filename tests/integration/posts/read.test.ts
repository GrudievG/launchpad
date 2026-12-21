import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { endUserProfiles } from "@/server/db/schema";
import { getPostForViewer, getPublishedPost } from "@/server/posts/read";
import { addMember, makeOrg, makePost, makeUser } from "../helpers/factories";

describe("post reads", () => {
  it("POST-AC-06: the published post carries the author's display name", async () => {
    const org = await makeOrg();
    const author = await makeUser({ name: "Ann" });
    const post = await makePost(org, author);
    const r = await getPublishedPost(org.orgId, post.publicId);
    expect(r?.post.id).toBe(post.id);
    expect(r?.authorName).toBe("Ann");
  });

  it("POST-EC-11: a deleted author shows as Deleted user", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const r = await getPublishedPost(org.orgId, post.publicId);
    expect(r?.authorName).toBe("Deleted user");
  });

  it("MOD-EC-07: a held name shows as Anonymous user in that org only", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const author = await makeUser({ name: "Ann" });
    const p1 = await makePost(org, author);
    const p2 = await makePost(other, author);
    await db.insert(endUserProfiles).values([
      {
        organizationId: org.id,
        userId: author.id,
        nameModerationState: "pending",
      },
      { organizationId: other.id, userId: author.id },
    ]);
    expect((await getPublishedPost(org.orgId, p1.publicId))?.authorName).toBe(
      "Anonymous user",
    );
    expect((await getPublishedPost(other.orgId, p2.publicId))?.authorName).toBe(
      "Ann",
    );
  });

  it("POST-EC-10: another org's public_id is not found", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const post = await makePost(other, null);
    expect(await getPublishedPost(org.orgId, post.publicId)).toBeNull();
    expect(await getPostForViewer(org.orgId, post.publicId, null)).toBeNull();
  });

  it("POST-EC-04: a held post is null for a stranger and the public read, returned for its author", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const stranger = await makeUser();
    for (const state of ["pending", "hidden"] as const) {
      const post = await makePost(org, author, { moderationState: state });
      expect(await getPublishedPost(org.orgId, post.publicId)).toBeNull();
      expect(await getPostForViewer(org.orgId, post.publicId, null)).toBeNull();
      expect(
        await getPostForViewer(org.orgId, post.publicId, {
          userId: stranger.id,
          isMember: false,
        }),
      ).toBeNull();
      const own = await getPostForViewer(org.orgId, post.publicId, {
        userId: author.id,
        isMember: false,
      });
      expect(own?.post.moderationState).toBe(state);
    }
  });

  it("POST-EC-17: a workspace member sees the held post", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const team = await makeUser();
    await addMember(org, team, "member");
    const post = await makePost(org, author, { moderationState: "pending" });
    const r = await getPostForViewer(org.orgId, post.publicId, {
      userId: team.id,
      isMember: true,
    });
    expect(r?.post.id).toBe(post.id);
  });

  it("POST-EC-04: getPostForViewer returns a published post to anyone", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    expect(
      (await getPostForViewer(org.orgId, post.publicId, null))?.post.id,
    ).toBe(post.id);
  });
});
