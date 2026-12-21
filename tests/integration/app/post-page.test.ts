import { beforeEach, describe, expect, it, vi } from "vitest";

// "use cache" is a no-op outside Next; its helpers need a Next request store.
const cacheTag = vi.fn();
vi.mock("next/cache", () => ({
  cacheTag: (...a: unknown[]) => cacheTag(...a),
  cacheLife: () => {},
}));
class RedirectMarker extends Error {
  constructor(readonly url: string) {
    super(`redirect ${url}`);
  }
}
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound() must not be called by the loader");
  },
  permanentRedirect: (url: string) => {
    throw new RedirectMarker(url);
  },
}));
let requestHeaders = new Headers();
vi.mock("next/headers", () => ({ headers: async () => requestHeaders }));
// Simulates a stale cached miss (the entry predates a publish).
const cacheState = vi.hoisted(() => ({ forceMiss: false }));
vi.mock("@/app/[orgSlug]/_lib/cached", async (importOriginal) => {
  const m =
    await importOriginal<typeof import("@/app/[orgSlug]/_lib/cached")>();
  return {
    ...m,
    getPublishedPostCached: (orgId: string, publicId: string) =>
      cacheState.forceMiss
        ? Promise.resolve(null)
        : m.getPublishedPostCached(orgId, publicId),
  };
});

import { getPublishedPostCached } from "@/app/[orgSlug]/_lib/cached";
import { postMetadata } from "@/app/[orgSlug]/_lib/post-metadata";
import { loadPostPage } from "@/app/[orgSlug]/_lib/post-page";
import { db } from "@/server/db/client";
import { endUserProfiles, votes } from "@/server/db/schema";
import { loadPostPageViewer } from "@/server/posts/page-viewer";
import { signInAs } from "../helpers/actors";
import { headersWith } from "../helpers/auth";
import {
  addMember,
  ban,
  makeComment,
  makeOrg,
  makePost,
  makeUser,
} from "../helpers/factories";

beforeEach(() => {
  requestHeaders = headersWith();
  cacheTag.mockReset();
  cacheState.forceMiss = false;
});

describe("post page loader", () => {
  it("POST-AC-06: the published post page shows title, body, status, count, author, date and comments", async () => {
    const org = await makeOrg();
    const maya = await makeUser({ name: "Maya Chen" });
    const leo = await makeUser({ name: "Leo Park" });
    const dana = await makeUser({ name: "Dana Ortiz" });
    const createdAt = new Date(Date.UTC(2026, 10, 28));
    const post = await makePost(org, maya, {
      title: "Dark mode for the dashboard",
      body: "Our team works late.",
      status: "planned",
      voteCount: 128,
      commentCount: 2,
      createdAt,
    });
    await makeComment(org, post, leo, {
      body: "+1",
      createdAt: new Date(Date.UTC(2026, 10, 29)),
    });
    // Deleted comment and a deleted account (COMMENT-AC-01/05).
    await makeComment(org, post, leo, {
      body: "secret",
      deletedAt: new Date(),
      createdAt: new Date(Date.UTC(2026, 11, 1)),
    });
    await makeComment(org, post, null, {
      body: "Would love this",
      createdAt: new Date(Date.UTC(2026, 10, 30)),
    });
    // Official reply, posted last but pinned first (COMMENT-AC-03).
    await makeComment(org, post, dana, {
      body: "Planned for Q1",
      isOfficial: true,
      createdAt: new Date(Date.UTC(2026, 11, 3)),
    });
    // A held comment never enters the public page (COMMENT-EC-01).
    await makeComment(org, post, leo, {
      body: "held",
      moderationState: "pending",
    });

    const page = await loadPostPage(org.slug, post.publicId);
    expect(page.kind).toBe("published");
    if (page.kind !== "published") return;
    expect(page.org.name).toBe(org.name);
    expect(page.data).toMatchObject({
      id: post.id,
      publicId: post.publicId,
      title: "Dark mode for the dashboard",
      body: "Our team works late.",
      status: "planned",
      voteCount: 128,
      commentCount: 2,
      authorName: "Maya Chen",
      createdAt,
      moderationState: "published",
    });
    expect(
      page.data.comments.map((c) => [c.authorName, c.body, c.isOfficial]),
    ).toEqual([
      ["Dana Ortiz", "Planned for Q1", true],
      ["Leo Park", "+1", false],
      ["Deleted user", "Would love this", false],
      ["Leo Park", "[deleted]", false],
    ]);
    expect(page.data.comments.map((c) => c.authorPlaceholder)).toEqual([
      false,
      false,
      true,
      false,
    ]);
    // No user ids in the public (cached) data.
    expect(JSON.stringify(page.data)).not.toContain(leo.id);
    expect(JSON.stringify(page.data)).not.toContain(maya.id);
    // Tagged with the tags the actions expire (design §5.6).
    expect(cacheTag).toHaveBeenCalledWith(`post:${post.id}`, `org:${org.id}`);
  });

  it("POST-AC-06: a held author name shows as Anonymous user", async () => {
    const org = await makeOrg();
    const author = await makeUser({ name: "Spammy" });
    await db.insert(endUserProfiles).values({
      organizationId: org.id,
      userId: author.id,
      nameModerationState: "pending",
    });
    const post = await makePost(org, author);
    const page = await loadPostPage(org.slug, post.publicId);
    expect(page.kind === "published" && page.data.authorName).toBe(
      "Anonymous user",
    );
  });

  it("POST-EC-04: a held post is not_found for a stranger and held for its author and members; held metadata has robots noindex", async () => {
    const org = await makeOrg();
    const { h: authorH, user: author } = await signInAs("author@example.com");
    const post = await makePost(org, author, {
      title: "Integrate with our ticketing tool",
      moderationState: "pending",
    });

    // Signed out, and a signed-in stranger: not found.
    expect(await getPublishedPostCached(org.id, post.publicId)).toBeNull();
    expect((await loadPostPage(org.slug, post.publicId)).kind).toBe(
      "not_found",
    );
    requestHeaders = (await signInAs("stranger@example.com")).h;
    expect((await loadPostPage(org.slug, post.publicId)).kind).toBe(
      "not_found",
    );

    // The author.
    requestHeaders = authorH;
    const asAuthor = await loadPostPage(org.slug, post.publicId);
    expect(asAuthor).toMatchObject({
      kind: "held",
      data: { title: "Integrate with our ticketing tool", comments: [] },
      viewer: { isAuthor: true, isMember: false },
    });
    expect(postMetadata(asAuthor).robots).toEqual({
      index: false,
      follow: false,
    });

    // A workspace member.
    const { h: memberH, user: m } = await signInAs("member@example.com");
    await addMember(org, m, "member");
    requestHeaders = memberH;
    expect(await loadPostPage(org.slug, post.publicId)).toMatchObject({
      kind: "held",
      viewer: { isAuthor: false, isMember: true },
    });

    // Published pages are indexable.
    const open = await makePost(org, null);
    const published = await loadPostPage(org.slug, open.publicId);
    expect(postMetadata(published).robots).toBeUndefined();
  });

  it("POST-EC-04: a post published after a cached miss (re-check) renders as published, for visitors and its author", async () => {
    const org = await makeOrg();
    const { h: authorH, user: author } = await signInAs("late@example.com");
    const post = await makePost(org, author, { title: "Published late" });
    const target = await makePost(org, null);
    const merged = await makePost(org, null, {
      status: "merged",
      mergedIntoId: target.id,
    });
    cacheState.forceMiss = true;

    const visitor = await loadPostPage(org.slug, post.publicId);
    expect(visitor).toMatchObject({
      kind: "published",
      data: { title: "Published late" },
    });
    expect(postMetadata(visitor).robots).toBeUndefined();
    requestHeaders = authorH;
    expect((await loadPostPage(org.slug, post.publicId)).kind).toBe(
      "published",
    );
    // POST-EC-12 holds on the uncached path too.
    const err = await loadPostPage(org.slug, merged.publicId).catch(
      (e: unknown) => e,
    );
    expect((err as RedirectMarker).url).toBe(
      `/${org.slug}/p/${target.publicId}`,
    );
  });

  it("POST-EC-10: another org's post, an unknown id and an unknown org are not_found", async () => {
    const acme = await makeOrg();
    const globex = await makeOrg();
    const post = await makePost(globex, null);
    expect((await loadPostPage(acme.slug, post.publicId)).kind).toBe(
      "not_found",
    );
    expect((await loadPostPage(acme.slug, "nope")).kind).toBe("not_found");
    expect((await loadPostPage("no-such-org", post.publicId)).kind).toBe(
      "not_found",
    );
  });

  it("POST-EC-12: a merged post's URL → 308 to its target", async () => {
    const org = await makeOrg();
    const target = await makePost(org, null, { title: "Target" });
    const source = await makePost(org, null, {
      status: "merged",
      mergedIntoId: target.id,
    });
    const err = await loadPostPage(org.slug, source.publicId).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(RedirectMarker);
    expect((err as RedirectMarker).url).toBe(
      `/${org.slug}/p/${target.publicId}`,
    );
  });
});

describe("post page viewer layer", () => {
  it("COMMENT-EC-01: a held comment is shown to its author and to members, never to others", async () => {
    const org = await makeOrg();
    const post = await makePost(org, null);
    const ann = await makeUser({ name: "Ann" });
    const bob = await makeUser({ name: "Bob" });
    const member = await makeUser({ name: "Mo" });
    await addMember(org, member);
    const held = await makeComment(org, post, ann, {
      body: "held",
      moderationState: "pending",
    });
    const own = await makeComment(org, post, ann, { body: "mine" });

    const asAnn = await loadPostPageViewer(org.orgId, ann.id, post.id);
    expect(asAnn.heldComments.map((c) => c.id)).toEqual([held.id]);
    expect(new Set(asAnn.ownCommentIds)).toEqual(new Set([held.id, own.id]));
    expect(
      (await loadPostPageViewer(org.orgId, bob.id, post.id)).heldComments,
    ).toEqual([]);
    expect(
      (
        await loadPostPageViewer(org.orgId, member.id, post.id)
      ).heldComments.map((c) => c.id),
    ).toEqual([held.id]);
  });

  it("POST-AC-08: the author may edit only an Open post without an official reply", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const other = await makeUser();
    const post = await makePost(org, author);
    const v = await loadPostPageViewer(org.orgId, author.id, post.id);
    expect(v).toMatchObject({ isAuthor: true, canEdit: true });
    expect(
      await loadPostPageViewer(org.orgId, other.id, post.id),
    ).toMatchObject({ isAuthor: false, canEdit: false, canDelete: false });

    const planned = await makePost(org, author, { status: "planned" });
    expect(
      (await loadPostPageViewer(org.orgId, author.id, planned.id)).canEdit,
    ).toBe(false);

    await makeComment(org, post, other, { isOfficial: true });
    expect(
      (await loadPostPageViewer(org.orgId, author.id, post.id)).canEdit,
    ).toBe(false);
  });

  it("POST-EC-19: Delete shows only while the author is the sole voter and nobody else commented", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const other = await makeUser();
    const post = await makePost(org, author);
    await makeComment(org, post, author, { body: "my own note" });
    expect(
      (await loadPostPageViewer(org.orgId, author.id, post.id)).canDelete,
    ).toBe(true);

    await makeComment(org, post, other);
    expect(
      (await loadPostPageViewer(org.orgId, author.id, post.id)).canDelete,
    ).toBe(false);

    const voted = await makePost(org, author);
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: voted.id, userId: other.id });
    expect(
      (await loadPostPageViewer(org.orgId, author.id, voted.id)).canDelete,
    ).toBe(false);
  });

  it("POST-EC-16: a banned author gets neither Edit nor Delete", async () => {
    const org = await makeOrg();
    const author = await makeUser();
    const post = await makePost(org, author);
    await ban(org, author);
    expect(
      await loadPostPageViewer(org.orgId, author.id, post.id),
    ).toMatchObject({ isAuthor: true, canEdit: false, canDelete: false });
  });
});
