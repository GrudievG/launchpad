import { describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { readOutbox } from "@/server/adapters/email/outbox";
import { db } from "@/server/db/client";
import { moderationChecks } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { createComment } from "@/server/comments/create";
import {
  applyRecheckResult,
  commentRecheck,
  enqueueRecheck,
  postRecheck,
  recheckAttempt,
  recheckEventId,
} from "@/server/moderation/recheck";
import { setClassifierForTests } from "@/server/adapters/moderation";
import { ModerationUnavailableError } from "@/server/adapters/moderation/types";
import { createPost } from "@/server/posts/create";
import { editPost } from "@/server/posts/edit";
import {
  makeOrg,
  makePost,
  makeUser,
  type TestOrg,
} from "../helpers/factories";
import {
  captureErrors,
  captureEvents,
  checksFor,
  postState,
  spyClassifier,
} from "../helpers/moderation";

type U = Awaited<ReturnType<typeof makeUser>>;
const clean = { flagged: false, categories: {}, scores: {} };
const flagged = {
  flagged: true,
  categories: { violence: true },
  scores: { violence: 0.9 },
};

async function heldPost(
  org: TestOrg,
  user: U,
  title = "Slow [[fake:timeout]]",
) {
  spyClassifier();
  const r = await createPost(org.orgId, user, {
    title,
    body: "",
    idempotencyKey: crypto.randomUUID(),
  });
  expect(r.post.moderationState).toBe("pending");
  return r.post;
}

describe("applyRecheckResult", () => {
  it("MOD-EC-02: a clean result publishes the pending post and returns its tags", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    const e = postRecheck(org.orgId, post);

    const r = await applyRecheckResult(e, clean, 2);
    expect(r.published).toBe(true);
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `org:${org.id}`, `post:${post.id}`].sort(),
    );
    expect((await postState(post.id)).state).toBe("published");
    const rows = await checksFor(post.id);
    expect(rows.at(-1)).toMatchObject({
      organizationId: org.id,
      provider: "openai",
      decision: "publish",
      flagged: false,
      contentVersion: e.version,
    });
  });

  it("MOD-EC-02: a clean result publishes a pending comment and increments comment_count", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await makePost(org, user);
    spyClassifier();
    const { comment } = await createComment(
      org.orgId,
      user,
      post.publicId,
      {
        body: "Slow [[fake:timeout]]",
        idempotencyKey: crypto.randomUUID(),
        official: false,
      },
      { isMember: false },
    );
    expect(comment.moderationState).toBe("pending");
    expect((await postState(post.id)).commentCount).toBe(0);

    const r = await applyRecheckResult(
      commentRecheck(org.orgId, comment),
      clean,
      1,
    );
    expect(r.published).toBe(true);
    expect(r.tags.sort()).toEqual(
      [`board:${org.id}`, `post:${post.id}`].sort(),
    );
    expect((await postState(post.id)).commentCount).toBe(1);
  });

  it("MOD-EC-02: a re-check still applies the org's current rules", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user, "Casino [[fake:timeout]]");
    await tenant(org.orgId).organization.update({ wordBlocklist: ["casino"] });

    const r = await applyRecheckResult(postRecheck(org.orgId, post), clean, 1);
    expect(r).toEqual({ published: false, tags: [] });
    expect((await postState(post.id)).state).toBe("pending");
    const rows = await checksFor(post.id);
    expect(rows.at(-1)).toMatchObject({ provider: "rules", decision: "hold" });
  });

  it("MOD-EC-05: a result for a stale version is ignored, but its row is logged", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    const stale = postRecheck(org.orgId, post);
    const edited = await editPost(org.orgId, user, post.publicId, {
      title: "Slow again [[fake:timeout]]",
      body: "",
    });
    expect(edited.post.moderationState).toBe("pending");

    const r = await applyRecheckResult(stale, clean, 1);
    expect(r).toEqual({ published: false, tags: [] });
    expect((await postState(post.id)).state).toBe("pending");
    const rows = await checksFor(post.id);
    expect(rows.at(-1)).toMatchObject({
      provider: "openai",
      decision: "publish",
      contentVersion: stale.version,
    });
    expect(stale.version).not.toBe(String(edited.post.updatedAt.getTime()));
  });

  it("MOD-EC-06: a human hide row blocks the publish", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    await tenant(org.orgId).moderationChecks.insert([
      {
        targetType: "post",
        targetId: post.id,
        provider: "human",
        decision: "hide",
        flagged: false,
      },
    ]);

    const r = await applyRecheckResult(postRecheck(org.orgId, post), clean, 1);
    expect(r).toEqual({ published: false, tags: [] });
    expect((await postState(post.id)).state).toBe("pending");
  });

  it("MOD-EC-06: hidden content is never republished by a re-check", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    await tenant(org.orgId).posts.update(post.id, {
      moderationState: "hidden",
    });

    const r = await applyRecheckResult(postRecheck(org.orgId, post), clean, 1);
    expect(r.published).toBe(false);
    expect((await postState(post.id)).state).toBe("hidden");
  });

  it("MOD-EC-01: a flagged result stays pending (row hold)", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);

    const r = await applyRecheckResult(
      postRecheck(org.orgId, post),
      flagged,
      3,
    );
    expect(r).toEqual({ published: false, tags: [] });
    expect((await postState(post.id)).state).toBe("pending");
    expect((await checksFor(post.id)).at(-1)).toMatchObject({
      provider: "openai",
      decision: "hold",
      flagged: true,
      categories: flagged.categories,
    });
  });

  it("MOD-EC-01: an error attempt logs an error row and stays pending", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);

    const r = await applyRecheckResult(
      postRecheck(org.orgId, post),
      "error",
      4,
    );
    expect(r.published).toBe(false);
    expect((await checksFor(post.id)).at(-1)).toMatchObject({
      provider: "openai",
      decision: "error",
      error: expect.stringContaining("attempt 4"),
    });
  });

  it("MOD-EC-11: a re-check for a target of another org changes nothing", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(a, user);
    const forged = { ...postRecheck(a.orgId, post), organizationId: b.id };

    const r = await applyRecheckResult(forged, clean, 1);
    expect(r).toEqual({ published: false, tags: [] });
    expect((await postState(post.id)).state).toBe("pending");
    const rows = await db.select().from(moderationChecks);
    expect(rows.every((x) => x.organizationId === a.id)).toBe(true);
  });

  it("MOD-EC-08: holding and publishing content sends no email", async () => {
    // The outbox is shared by the whole run: compare before and after.
    const before = (await readOutbox(env.EMAIL_OUTBOX_DIR!)).length;
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    await applyRecheckResult(postRecheck(org.orgId, post), clean, 1);
    expect((await postState(post.id)).state).toBe("published");
    expect(await readOutbox(env.EMAIL_OUTBOX_DIR!)).toHaveLength(before);
  });
});

describe("recheckAttempt (one job attempt)", () => {
  it("MOD-EC-02: classifies the current text in phase job", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    const classify = spyClassifier();

    const r = await recheckAttempt(postRecheck(org.orgId, post), 1);
    expect(r).toEqual(clean);
    expect(classify).toHaveBeenCalledExactlyOnceWith(
      "Slow [[fake:timeout]]\n\n",
      { timeoutMs: 10_000, phase: "job" },
    );
  });

  it("MOD-EC-01: an unavailable classifier logs the attempt's error row and returns error", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    setClassifierForTests({
      classify: async () => {
        throw new ModerationUnavailableError("down");
      },
    });

    expect(await recheckAttempt(postRecheck(org.orgId, post), 2)).toBe("error");
    expect((await checksFor(post.id)).at(-1)).toMatchObject({
      provider: "openai",
      decision: "error",
      error: expect.stringContaining("attempt 2"),
    });
    expect((await postState(post.id)).state).toBe("pending");
  });

  it("MOD-EC-05: a stale, published or missing target is skipped without classifying", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    const stale = postRecheck(org.orgId, post);
    await editPost(org.orgId, user, post.publicId, {
      title: "Slow again [[fake:timeout]]",
      body: "",
    });
    const classify = spyClassifier();

    expect(await recheckAttempt(stale, 1)).toBe("skip");
    expect(
      await recheckAttempt({ ...stale, targetId: crypto.randomUUID() }, 1),
    ).toBe("skip");
    expect(classify).not.toHaveBeenCalled();
  });
});

describe("enqueueRecheck", () => {
  it("MOD-EC-01: sends the event with id recheck:{type}:{id}:{version}", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    const sent = captureEvents();
    const e = postRecheck(org.orgId, post);

    await enqueueRecheck(e);
    expect(sent).toHaveLength(1);
    expect(sent[0].id).toBe(
      `recheck:post:${post.id}:${String(post.updatedAt.getTime())}`,
    );
    expect(recheckEventId(e)).toBe(sent[0].id);
  });

  it("MOD-EC-01: a sending failure is reported, does not throw, and the content stays pending", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    const post = await heldPost(org, user);
    captureEvents({ fail: true });
    const errors = captureErrors();

    await expect(
      enqueueRecheck(postRecheck(org.orgId, post)),
    ).resolves.toBeUndefined();
    expect(errors).toHaveLength(1);
    expect(errors[0].context).toMatchObject({
      where: "enqueueRecheck",
      targetType: "post",
      targetId: post.id,
    });
    expect((await postState(post.id)).state).toBe("pending");
  });
});
