import { describe, expect, it, vi } from "vitest";

// "use cache" is a no-op outside Next; its helpers need a Next request store.
vi.mock("next/cache", () => ({ cacheTag: () => {}, cacheLife: () => {} }));

import { GET } from "@/app/api/boards/[orgSlug]/posts/route";
import { signInAs } from "../helpers/actors";
import { headersWith } from "../helpers/auth";
import { makeOrg, makePost, type TestOrg } from "../helpers/factories";
import { db } from "@/server/db/client";
import { votes } from "@/server/db/schema";

type Body = {
  rows: { id: string; title: string }[];
  nextCursor: string | null;
  voted: string[];
};

function call(
  slug: string,
  query: Record<string, string> = {},
  headers: Headers = headersWith(),
) {
  const url = new URL(`http://localhost:3000/api/boards/${slug}/posts`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return GET(new Request(url, { headers }), {
    params: Promise.resolve({ orgSlug: slug }),
  });
}

/** `n` published posts, newest last (New sort lists them in reverse). */
async function seed(org: TestOrg, n: number) {
  const out = [];
  for (let i = 0; i < n; i++)
    out.push(
      await makePost(org, null, {
        title: `Idea ${i}`,
        createdAt: new Date(Date.UTC(2026, 11, 1, 0, i)),
      }),
    );
  return out;
}

describe("GET /api/boards/{slug}/posts (Load more)", () => {
  it("POST-AC-02: Load more returns the next 20 after the cursor", async () => {
    const org = await makeOrg();
    const posts = await seed(org, 45);
    const { h, user } = await signInAs("reader@example.com");
    // The viewer voted on one post of page 2 (Idea 10).
    await db.insert(votes).values({
      organizationId: org.id,
      postId: posts[10].id,
      userId: user.id,
    });

    const first = await call(org.slug, { sort: "new" }, h);
    expect(first.status).toBe(200);
    const p1 = (await first.json()) as Body;
    expect(p1.rows.map((r) => r.title)).toEqual(
      Array.from({ length: 20 }, (_, i) => `Idea ${44 - i}`),
    );
    expect(p1.nextCursor).not.toBeNull();
    expect(p1.voted).toEqual([]);

    const second = await call(
      org.slug,
      { sort: "new", cursor: p1.nextCursor! },
      h,
    );
    const p2 = (await second.json()) as Body;
    expect(p2.rows.map((r) => r.title)).toEqual(
      Array.from({ length: 20 }, (_, i) => `Idea ${24 - i}`),
    );
    expect(p2.voted).toEqual([posts[10].id]);

    const third = (await (
      await call(org.slug, { sort: "new", cursor: p2.nextCursor! }, h)
    ).json()) as Body;
    expect(third.rows).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
  });

  it("POST-AC-02: Load more ignores a client-supplied limit (20 per page)", async () => {
    const org = await makeOrg();
    await seed(org, 25);
    const r = (await (
      await call(org.slug, { sort: "new", limit: "100" })
    ).json()) as Body;
    expect(r.rows).toHaveLength(20);
  });

  it("Load more: garbage cursor → 400", async () => {
    const org = await makeOrg();
    await seed(org, 25);
    // A New cursor is not a Top cursor.
    const p1 = (await (await call(org.slug, { sort: "new" })).json()) as Body;
    for (const query of <Record<string, string>[]>[
      { cursor: p1.nextCursor! },
      { cursor: "garbage" },
      { cursor: "" },
      { sort: "sideways" },
      { status: "merged" },
      { status: "nope" },
    ]) {
      const r = await call(org.slug, query);
      expect(r.status, JSON.stringify(query)).toBe(400);
      expect(await r.json()).toEqual({ error: "invalid_cursor" });
    }
  });

  it("POST-AC-01: Load more never returns held posts", async () => {
    const org = await makeOrg();
    await seed(org, 21);
    await makePost(org, null, {
      title: "Pending",
      moderationState: "pending",
      createdAt: new Date(Date.UTC(2026, 10, 1)),
    });
    await makePost(org, null, {
      title: "Hidden",
      moderationState: "hidden",
      createdAt: new Date(Date.UTC(2026, 10, 2)),
    });
    const p1 = (await (
      await call(org.slug, { sort: "new", status: "all" })
    ).json()) as Body;
    const p2 = (await (
      await call(org.slug, {
        sort: "new",
        status: "all",
        cursor: p1.nextCursor!,
      })
    ).json()) as Body;
    const titles = [...p1.rows, ...p2.rows].map((r) => r.title);
    expect(titles).toHaveLength(21);
    expect(titles).not.toContain("Pending");
    expect(titles).not.toContain("Hidden");
  });

  it("Load more: an unknown org is 404", async () => {
    const r = await call("no-such-org");
    expect(r.status).toBe(404);
  });
});
