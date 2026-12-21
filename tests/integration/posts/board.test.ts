import { describe, expect, it } from "vitest";
import { ValidationError } from "@/server/errors";
import { getBoardPage, type StatusFilter } from "@/server/posts/board";
import { makeOrg, makePost } from "../helpers/factories";

const page = (
  orgId: Parameters<typeof getBoardPage>[0],
  sort: "top" | "new",
  status: StatusFilter = "default",
  cursor: string | null = null,
) => getBoardPage(orgId, { sort, status, cursor, limit: 20 });

describe("getBoardPage", () => {
  it("POST-AC-01: lists only published, non-merged posts of the org's default board", async () => {
    const org = await makeOrg();
    const other = await makeOrg();
    const pub = await makePost(org, null, { title: "Published" });
    await makePost(org, null, { title: "Pending", moderationState: "pending" });
    await makePost(org, null, { title: "Hidden", moderationState: "hidden" });
    await makePost(org, null, {
      title: "Merged",
      status: "merged",
      mergedIntoId: pub.id,
    });
    await makePost(other, null, { title: "Other org" });

    const r = await page(org.orgId, "top", "all");
    expect(r.rows.map((p) => p.title)).toEqual(["Published"]);
    expect(r.total).toBe(1);
    expect(r.rows[0]).toMatchObject({
      publicId: pub.publicId,
      status: "open",
      voteCount: 0,
      commentCount: 0,
      excerpt: "Details",
    });
  });

  it("POST-AC-01: the short body is plain text, not raw Markdown, cut to 300 characters", async () => {
    const org = await makeOrg();
    await makePost(org, null, {
      title: "md",
      body: "## Why\n\n**Dark** mode, see [the docs](https://x.dev/a).\n\n- `one`\n- two",
    });
    await makePost(org, null, {
      title: "long",
      body: `# Head\n\n${"word ".repeat(200)}`,
    });

    const r = await page(org.orgId, "new", "all");
    const byTitle = Object.fromEntries(r.rows.map((p) => [p.title, p.excerpt]));
    expect(byTitle.md).toBe("Why Dark mode, see the docs. one two");
    expect(byTitle.long).toHaveLength(300);
    expect(byTitle.long!.startsWith("Head word word")).toBe(true);
  });

  it("POST-AC-01: a markup-heavy body is not cut mid-link before plainText", async () => {
    const org = await makeOrg();
    const link = `[a](https://example.com/${"x".repeat(100)}) `;
    await makePost(org, null, { title: "links", body: link.repeat(35) });

    const r = await page(org.orgId, "new", "all");
    expect(r.rows[0]!.excerpt).toBe(Array(35).fill("a").join(" "));
  });

  it("POST-AC-02: Top orders by vote_count, then created_at desc, then id desc", async () => {
    const org = await makeOrg();
    const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m));
    await makePost(org, null, {
      title: "a",
      voteCount: 5,
      createdAt: t(1),
    });
    const b = await makePost(org, null, {
      title: "b",
      voteCount: 5,
      createdAt: t(2),
    });
    await makePost(org, null, {
      title: "c",
      voteCount: 9,
      createdAt: t(0),
    });
    const d = await makePost(org, null, {
      title: "d",
      voteCount: 5,
      createdAt: t(2),
    });
    const tie = [b, d]
      .sort((x, y) => (x.id < y.id ? 1 : -1))
      .map((p) => p.title);

    const r = await page(org.orgId, "top");
    expect(r.rows.map((p) => p.title)).toEqual(["c", ...tie, "a"]);
  });

  it("POST-AC-02: New orders by created_at desc, then id desc", async () => {
    const org = await makeOrg();
    const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 0, m));
    await makePost(org, null, { title: "old", voteCount: 50, createdAt: t(0) });
    await makePost(org, null, { title: "new", voteCount: 0, createdAt: t(5) });
    const r = await page(org.orgId, "new");
    expect(r.rows.map((p) => p.title)).toEqual(["new", "old"]);
  });

  it("POST-AC-02: 20 per page with a cursor that walks every post exactly once", async () => {
    const org = await makeOrg();
    // 45 posts with default created_at (microsecond precision), many ties.
    for (let i = 0; i < 45; i++)
      await makePost(org, null, { title: `p${i}`, voteCount: i % 3 });

    for (const sort of ["top", "new"] as const) {
      const seen: string[] = [];
      let cursor: string | null = null;
      const sizes: number[] = [];
      do {
        const r = await page(org.orgId, sort, "default", cursor);
        expect(r.total).toBe(45);
        sizes.push(r.rows.length);
        seen.push(...r.rows.map((p) => p.id));
        cursor = r.nextCursor;
      } while (cursor);
      expect(sizes).toEqual([20, 20, 5]);
      expect(new Set(seen).size).toBe(45);
    }
  });

  it("POST-AC-02: the last full page has no next cursor", async () => {
    const org = await makeOrg();
    for (let i = 0; i < 20; i++) await makePost(org, null);
    const r = await page(org.orgId, "top");
    expect(r.rows).toHaveLength(20);
    expect(r.nextCursor).toBeNull();
  });

  it("VOTE-AC-12: Top reads the denormalized vote_count (no counting)", async () => {
    const org = await makeOrg();
    // Drifted: no vote rows at all, but vote_count says 7.
    await makePost(org, null, { title: "drifted", voteCount: 7 });
    await makePost(org, null, { title: "plain", voteCount: 1 });
    const r = await page(org.orgId, "top");
    expect(r.rows.map((p) => [p.title, p.voteCount])).toEqual([
      ["drifted", 7],
      ["plain", 1],
    ]);
  });

  it("POST-AC-03: status filter; the default hides Closed and shows Shipped", async () => {
    const org = await makeOrg();
    await makePost(org, null, { title: "open" });
    await makePost(org, null, { title: "planned", status: "planned" });
    await makePost(org, null, { title: "shipped", status: "shipped" });
    await makePost(org, null, { title: "closed", status: "closed" });

    const titles = async (s: StatusFilter) =>
      (await page(org.orgId, "new", s)).rows.map((p) => p.title).sort();
    expect(await titles("default")).toEqual(["open", "planned", "shipped"]);
    expect(await titles("all")).toEqual([
      "closed",
      "open",
      "planned",
      "shipped",
    ]);
    expect(await titles("planned")).toEqual(["planned"]);
    expect(await titles("closed")).toEqual(["closed"]);
    expect(await titles("merged")).toEqual([]);
    expect((await page(org.orgId, "new", "planned")).total).toBe(1);
  });

  it("POST-AC-02: an invalid cursor or a cursor of the other sort is rejected", async () => {
    const org = await makeOrg();
    for (let i = 0; i < 21; i++) await makePost(org, null);
    const first = await page(org.orgId, "new");
    await expect(
      page(org.orgId, "top", "default", "garbage"),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      page(org.orgId, "top", "default", first.nextCursor),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("POST-AC-02: the page size is clamped to 20 whatever the caller asks", async () => {
    const org = await makeOrg();
    for (let i = 0; i < 25; i++) await makePost(org, null);
    const r = await getBoardPage(org.orgId, {
      sort: "new",
      status: "default",
      cursor: null,
      limit: 500,
    });
    expect(r.rows).toHaveLength(20);
    expect(r.nextCursor).not.toBeNull();
  });
});
