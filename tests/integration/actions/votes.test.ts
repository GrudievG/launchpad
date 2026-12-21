import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { setVoteCore } from "@/actions/_lib/public-cores";
import { boardTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { endUserProfiles, posts } from "@/server/db/schema";
import { headersWith } from "../helpers/auth";
import { denyRateLimits, signInAs } from "../helpers/actors";
import {
  addMember,
  ban,
  makeOrg,
  makePost,
  makeUser,
} from "../helpers/factories";
import { captureEvents, captureEventsWith } from "../helpers/moderation";

beforeEach(() => {
  captureEvents();
});

describe("setVoteCore", () => {
  it("VOTE-AC-01: a vote returns the new state and count with post + board tags", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    expect(
      await setVoteCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        voted: true,
      }),
    ).toEqual({
      ok: true,
      data: { voted: true, voteCount: 2 },
      tags: [postTag(post.id), boardTag(org.id)],
    });
    expect(
      await setVoteCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        voted: false,
      }),
    ).toEqual({
      ok: true,
      data: { voted: false, voteCount: 1 },
      tags: [postTag(post.id), boardTag(org.id)],
    });
  });

  it("VOTE-EC-09: a vote after the status changed to shipped is forbidden and names the new status", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    await db
      .update(posts)
      .set({ status: "shipped" })
      .where(eq(posts.id, post.id));
    expect(
      await setVoteCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        voted: true,
      }),
    ).toEqual({
      ok: false,
      error: {
        code: "forbidden",
        message: "Voting is closed for this idea",
        details: { status: "shipped" },
      },
      tags: [],
    });
  });

  it("VOTE-EC-09: the closed rejection under the post lock also names the status", async () => {
    // The domain check (inside the transaction) is the one an in-flight
    // vote hits when the status changes between the action's checks and
    // the row lock.
    const { setVote } = await import("@/server/votes/set-vote");
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), { status: "closed" });
    const voter = await makeUser({ name: "V" });
    await expect(
      setVote(org.orgId, voter, post.publicId, true),
    ).rejects.toMatchObject({
      code: "forbidden",
      message: "Voting is closed for this idea",
      details: { status: "closed" },
    });
  });

  it("VOTE-EC-04: closed and merged posts reject votes and unvotes", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const target = await makePost(org, await makeUser());
    for (const status of ["closed", "merged"] as const) {
      const post = await makePost(org, await makeUser(), {
        status,
        mergedIntoId: status === "merged" ? target.id : null,
      });
      for (const voted of [true, false]) {
        const res = await setVoteCore(h, {
          orgSlug: org.slug,
          publicId: post.publicId,
          voted,
        });
        expect(res).toEqual(
          expect.objectContaining({
            ok: false,
            error: expect.objectContaining({
              message: "Voting is closed for this idea",
            }),
          }),
        );
      }
    }
  });

  it("VOTE-EC-07: a member sees a held post but can't vote on it", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser(), {
      moderationState: "pending",
    });
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user);
    expect(
      await setVoteCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        voted: true,
      }),
    ).toEqual({
      ok: false,
      error: { code: "forbidden", message: "Voting opens once approved" },
      tags: [],
    });
  });

  it("VOTE-EC-06: over the limit → rate_limited with the spec copy", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h } = await signInAs("a@x.com");
    denyRateLimits();
    expect(
      await setVoteCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        voted: true,
      }),
    ).toEqual({
      ok: false,
      error: { code: "rate_limited", message: "Too many votes, slow down" },
      tags: [],
    });
  });

  it("VOTE-AC-03: every server-side failure returns ok: false with a message and no tags", async () => {
    const org = await makeOrg();
    const open = await makePost(org, await makeUser());
    const held = await makePost(org, await makeUser(), {
      moderationState: "pending",
    });
    const closed = await makePost(org, await makeUser(), { status: "closed" });
    const { h } = await signInAs("a@x.com");
    const { h: bannedH, user: banned } = await signInAs("b@x.com");
    await ban(org, banned);
    const vote = (hh: Headers, publicId: string, voted: unknown = true) =>
      setVoteCore(hh, { orgSlug: org.slug, publicId, voted });

    const failures = [
      await vote(headersWith(), open.publicId), // signed out
      await setVoteCore(h, {
        orgSlug: "no-such-org",
        publicId: open.publicId,
        voted: true,
      }),
      await vote(h, held.publicId), // held, stranger
      await vote(bannedH, open.publicId), // banned
      await vote(h, closed.publicId), // closed
      await vote(h, open.publicId, "yes"), // invalid input
    ];
    denyRateLimits();
    failures.push(await vote(h, open.publicId)); // rate limited

    for (const res of failures) {
      expect(res.ok).toBe(false);
      if (res.ok) continue;
      expect(res.error.message).toEqual(expect.any(String));
      expect(res.error.message.length).toBeGreaterThan(0);
      expect(res.tags).toEqual([]);
    }
    expect(failures.map((r) => !r.ok && r.error.code)).toEqual([
      "unauthorized",
      "not_found",
      "not_found",
      "forbidden",
      "forbidden",
      "invalid",
      "rate_limited",
    ]);
  });

  it("MOD-AC-12: a first vote in an org enqueues the new profile's name re-check after commit", async () => {
    const org = await makeOrg();
    const post = await makePost(org, await makeUser());
    const { h, user } = await signInAs("a@x.com", "Ann");
    const profileVisible: boolean[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType !== "profile") return;
      const rows = await db
        .select()
        .from(endUserProfiles)
        .where(eq(endUserProfiles.id, e.data.targetId));
      profileVisible.push(rows.length === 1);
    });
    const res = await setVoteCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      voted: true,
    });
    expect(res.ok).toBe(true);
    const [profile] = await db
      .select()
      .from(endUserProfiles)
      .where(
        and(
          eq(endUserProfiles.organizationId, org.id),
          eq(endUserProfiles.userId, user.id),
        ),
      );
    expect(events).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          targetType: "profile",
          targetId: profile.id,
        }),
      }),
    ]);
    expect(profileVisible).toEqual([true]);
  });
});
