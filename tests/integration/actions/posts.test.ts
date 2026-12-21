import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import {
  createPostCore,
  deletePostCore,
  editPostCore,
} from "@/actions/_lib/public-cores";
import { boardTag, orgTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import { endUserProfiles, posts, type User } from "@/server/db/schema";
import { contentVersion } from "@/server/moderation/version";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { signInAs, storedUser } from "../helpers/actors";
import {
  ban,
  makeOrg,
  makePost,
  makeUser,
  type TestOrg,
} from "../helpers/factories";
import {
  captureEvents,
  captureEventsWith,
  checksFor,
} from "../helpers/moderation";

const key = (n: number) =>
  `0193f1a0-0000-7000-8000-${String(n).padStart(12, "0")}`;

beforeEach(() => {
  captureEvents();
});

async function profileOf(org: TestOrg, u: User) {
  const [row] = await db
    .select()
    .from(endUserProfiles)
    .where(
      and(
        eq(endUserProfiles.organizationId, org.id),
        eq(endUserProfiles.userId, u.id),
      ),
    );
  return row;
}

async function postByPublicId(publicId: string) {
  const [row] = await db
    .select()
    .from(posts)
    .where(eq(posts.publicId, publicId));
  return row;
}

describe("createPostCore", () => {
  it("POST-AC-04: creates a published post and returns its page and tags", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h } = await signInAs("a@x.com");
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "Please",
      idempotencyKey: key(1),
    });
    if (!res.ok) throw new Error(res.error.message);
    const post = await postByPublicId(res.data.publicId);
    expect(res.data).toEqual({
      publicId: post.publicId,
      state: "published",
      redirectTo: `/${org.slug}/p/${post.publicId}`,
    });
    expect(res.tags).toEqual([boardTag(org.id), postTag(post.id)]);
  });

  it("POST-EC-01: a retry with the same key returns the same post", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h } = await signInAs("a@x.com");
    const input = {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
    };
    const a = await createPostCore(h, input);
    const b = await createPostCore(h, input);
    expect(a.ok && b.ok && a.data.publicId === b.data.publicId).toBe(true);
  });

  it("POST-EC-02: titles under 3 characters, zero-width-only titles and long bodies are rejected", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const base = { orgSlug: org.slug, body: "", idempotencyKey: key(1) };
    for (const title of ["ab", "​​​", "  a​ "]) {
      expect(await createPostCore(h, { ...base, title })).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { title: "Use at least 3 characters." },
        }),
        tags: [],
      });
    }
    const res = await createPostCore(h, {
      ...base,
      title: "Fine title",
      body: "x".repeat(5001),
    });
    expect(res).toEqual({
      ok: false,
      error: expect.objectContaining({
        fieldErrors: { body: "Shorten the details to 5,000 characters." },
      }),
      tags: [],
    });
    expect(await db.select().from(posts)).toHaveLength(0);
  });

  it("POST-EC-07: a banned user gets the ban copy", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    await ban(org, user);
    expect(
      await createPostCore(h, {
        orgSlug: org.slug,
        title: "Dark mode",
        body: "",
        idempotencyKey: key(1),
      }),
    ).toEqual({
      ok: false,
      error: {
        code: "forbidden",
        message: `You can't post on the ${org.name} board. Your draft stays in this browser.`,
      },
      tags: [],
    });
  });

  it("POST-EC-13: a classifier timeout gives a pending post and its page, not an error", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode [[fake:timeout]]",
      body: "",
      idempotencyKey: key(1),
    });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.data).toEqual({
      publicId: expect.any(String),
      state: "pending",
      redirectTo: `/${org.slug}/p/${res.data.publicId}`,
    });
  });

  it("MOD-EC-01: the post re-check is sent after the transaction commits", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com");
    const statesAtSend: (string | undefined)[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "post") {
        // Another connection: sees the row only if it was committed.
        const [row] = await db
          .select()
          .from(posts)
          .where(eq(posts.id, e.data.targetId));
        statesAtSend.push(row?.moderationState);
      }
    });
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode [[fake:timeout]]",
      body: "",
      idempotencyKey: key(1),
    });
    if (!res.ok) throw new Error(res.error.message);
    const post = await postByPublicId(res.data.publicId);
    expect(events.filter((e) => e.data.targetType === "post")).toEqual([
      expect.objectContaining({
        data: {
          organizationId: org.id,
          targetType: "post",
          targetId: post.id,
          version: contentVersion(post.updatedAt),
        },
      }),
    ]);
    expect(statesAtSend).toEqual(["pending"]);
  });

  it("MOD-AC-12: a first post in an org enqueues the new profile's name re-check after commit", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com", "Ann");
    const visible: boolean[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "profile")
        visible.push((await profileOf(org, user)) !== undefined);
    });
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
    });
    expect(res.ok).toBe(true);
    const profile = await profileOf(org, user);
    expect(profile.nameModerationState).toBe("pending");
    expect(events.filter((e) => e.data.targetType === "profile")).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({ targetId: profile.id }),
      }),
    ]);
    expect(visible).toEqual([true]);
  });

  it("POST-AC-12: an empty name + displayName saves the name and checks it for this org", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com", "");
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
      displayName: "  Ann Lee ",
    });
    expect(res.ok).toBe(true);
    expect((await storedUser(user.id)).name).toBe("Ann Lee");
    const profile = await profileOf(org, user);
    expect(profile.nameModerationState).toBe("published");
    const checks = await checksFor(profile.id);
    expect(checks.map((c) => c.targetType)).toContain("profile");
    if (res.ok) expect(res.tags).toContain(orgTag(org.id));
  });

  it("POST-AC-12: a saved name's tags are returned even when the post write then fails", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const { h, user } = await signInAs("a@x.com", "");
    // The same key already used by this author in another org → conflict
    // after the name was committed in its own transaction.
    await makePost(other, user, { idempotencyKey: key(7) });

    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(7),
      displayName: "Ann Lee",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe("conflict");
    expect((await storedUser(user.id)).name).toBe("Ann Lee");
    expect(res.tags).toContain(orgTag(org.id));
  });

  it("POST-AC-12: an empty name without displayName is a displayName field error", async () => {
    const org = await makeOrg();
    const { h } = await signInAs("a@x.com", "");
    for (const displayName of [undefined, "   ", "​"]) {
      const res = await createPostCore(h, {
        orgSlug: org.slug,
        title: "Dark mode",
        body: "",
        idempotencyKey: key(1),
        ...(displayName === undefined ? {} : { displayName }),
      });
      expect(res).toEqual({
        ok: false,
        error: expect.objectContaining({
          code: "invalid",
          fieldErrors: { displayName: "Enter a name." },
        }),
        tags: [],
      });
    }
    const long = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
      displayName: "x".repeat(51),
    });
    expect(long).toEqual({
      ok: false,
      error: expect.objectContaining({
        fieldErrors: { displayName: "Shorten the name to 50 characters." },
      }),
      tags: [],
    });
    expect(await db.select().from(posts)).toHaveLength(0);
  });

  it("POST-AC-12: a displayName sent by a user who has a name is ignored", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com", "Ann");
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
      displayName: "x".repeat(80),
    });
    expect(res.ok).toBe(true);
    expect((await storedUser(user.id)).name).toBe("Ann");
  });

  it("MOD-AC-12: saving a name returns org tags for each org and enqueues other orgs' re-checks after commit", async () => {
    const orgA = await makeOrg();
    const orgB = await makeOrg();
    const { h, user } = await signInAs("a@x.com", "");
    // An existing profile in B (created while the name was empty).
    await db
      .insert(endUserProfiles)
      .values({ organizationId: orgB.id, userId: user.id });
    const namesAtSend: string[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "profile")
        namesAtSend.push((await storedUser(user.id)).name);
    });
    const res = await createPostCore(h, {
      orgSlug: orgA.slug,
      title: "Dark mode",
      body: "",
      idempotencyKey: key(1),
      displayName: "Ann",
    });
    if (!res.ok) throw new Error(res.error.message);
    expect(res.tags).toEqual(
      expect.arrayContaining([orgTag(orgA.id), orgTag(orgB.id)]),
    );
    const profileB = await profileOf(orgB, user);
    expect(profileB.nameModerationState).toBe("pending");
    expect(events.filter((e) => e.data.targetType === "profile")).toEqual([
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: orgB.id,
          targetId: profileB.id,
        }),
      }),
    ]);
    expect(namesAtSend).toEqual(["Ann"]);
  });

  it("POST-EC-03: the stored body keeps the raw text (sanitising happens at render)", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h } = await signInAs("a@x.com");
    const body =
      '<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror="a()">';
    const res = await createPostCore(h, {
      orgSlug: org.slug,
      title: "XSS",
      body,
      idempotencyKey: key(1),
    });
    if (!res.ok) throw new Error(res.error.message);
    expect((await postByPublicId(res.data.publicId)).body).toBe(body);
  });
});

describe("editPostCore / deletePostCore", () => {
  it("POST-AC-07: the author edits their post and gets post + board tags", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    const res = await editPostCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      title: "New title",
      body: "More",
    });
    expect(res).toEqual({
      ok: true,
      data: { publicId: post.publicId, state: "published" },
      tags: [boardTag(org.id), postTag(post.id)],
    });
    expect((await postByPublicId(post.publicId)).title).toBe("New title");
  });

  it("POST-AC-07: the author can edit their own held post", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user, { moderationState: "pending" });
    const res = await editPostCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      title: "New title",
      body: "",
    });
    expect(res.ok).toBe(true);
  });

  it("MOD-EC-01: an edit that times out sends the post re-check after commit", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    const versionsAtSend: string[] = [];
    const events = captureEventsWith(async (e) => {
      if (e.data.targetType === "post") {
        const [row] = await db
          .select()
          .from(posts)
          .where(eq(posts.id, post.id));
        versionsAtSend.push(contentVersion(row.updatedAt));
      }
    });
    const res = await editPostCore(h, {
      orgSlug: org.slug,
      publicId: post.publicId,
      title: "New [[fake:timeout]]",
      body: "",
    });
    expect(res).toEqual(
      expect.objectContaining({
        ok: true,
        data: { publicId: post.publicId, state: "pending" },
      }),
    );
    const posted = events.filter((e) => e.data.targetType === "post");
    expect(posted).toHaveLength(1);
    expect(versionsAtSend).toEqual([posted[0].data.version]);
  });

  it("POST-AC-09: the sole voter deletes their post and is sent to the board", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    expect(
      await deletePostCore(h, { orgSlug: org.slug, publicId: post.publicId }),
    ).toEqual({
      ok: true,
      data: { redirectTo: `/${org.slug}` },
      tags: [boardTag(org.id), postTag(post.id)],
    });
    expect(await postByPublicId(post.publicId)).toBeUndefined();
  });

  it("POST-EC-04: a stranger can't edit someone's held post (not found)", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author, { moderationState: "pending" });
    const { h } = await signInAs("b@x.com");
    expect(
      await editPostCore(h, {
        orgSlug: org.slug,
        publicId: post.publicId,
        title: "Taken over",
        body: "",
      }),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "not_found" }),
      }),
    );
  });
});

describe("editPostCore rate limit (shares the post bucket)", () => {
  const edit = (h: Headers, slug: string, publicId: string, n: number) =>
    editPostCore(h, {
      orgSlug: slug,
      publicId,
      title: `Edited title ${n}`,
      body: "",
    });

  it("POST-EC-08: editing a post consumes the post rate limit (5 per hour, shared with creating)", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    for (let n = 1; n <= 5; n++)
      expect((await edit(h, org.slug, post.publicId, n)).ok).toBe(true);

    expect(await edit(h, org.slug, post.publicId, 6)).toEqual(
      expect.objectContaining({
        ok: false,
        error: {
          code: "rate_limited",
          message: "You're posting too fast. Try again in a little while.",
        },
      }),
    );
    // Same per-user bucket: creating is now limited too.
    expect(
      await createPostCore(h, {
        orgSlug: org.slug,
        title: "Another idea",
        body: "",
        idempotencyKey: key(9),
      }),
    ).toEqual(
      expect.objectContaining({
        ok: false,
        error: expect.objectContaining({ code: "rate_limited" }),
      }),
    );
  });

  it("POST-EC-15: editing a post fails open when the limiter is unavailable", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const { h, user } = await signInAs("a@x.com");
    const post = await makePost(org, user);
    setRateLimiterForTests({
      limit: async () => {
        throw new Error("limiter down");
      },
    });
    expect((await edit(h, org.slug, post.publicId, 1)).ok).toBe(true);
  });
});
