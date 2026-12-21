import { describe, expect, it } from "vitest";
import {
  metaDescription,
  postMetadata,
} from "@/app/[orgSlug]/_lib/post-metadata";
import type { PostPage } from "@/app/[orgSlug]/_lib/post-page";
import { plainText } from "@/lib/plain-text";

const org = { id: "o", name: "Acme", slug: "acme", boardName: "Feedback" };
const data = {
  id: "p",
  publicId: "abc",
  title: "Dark mode",
  body: "",
  status: "open" as const,
  moderationState: "published" as const,
  voteCount: 1,
  commentCount: 0,
  authorName: "Maya",
  createdAt: new Date(0),
  comments: [],
};
const published = (body: string): PostPage => ({
  kind: "published",
  org,
  data: { ...data, body },
});

describe("post page metadata", () => {
  it("POST-AC-10: description is the body's first 155 plain-text chars", () => {
    const body = `## Why\n\nOur **team** works _late_ and the [white dashboard](https://x.y) is hard on the eyes. ${"More text. ".repeat(30)}`;
    const meta = postMetadata(published(body));
    expect(meta.title).toBe("Dark mode · Acme");
    const d = meta.description!;
    expect(d.length).toBe(155);
    expect(
      d.startsWith("Why Our team works late and the white dashboard is hard"),
    ).toBe(true);
    expect(d).not.toMatch(/[*_#[\]()]/);
    expect(meta.robots).toBeUndefined();
  });

  it("POST-AC-10: a post without a body falls back to the board's subtitle", () => {
    expect(postMetadata(published("")).description).toBe(
      "Tell Acme what to build next. Vote on ideas you need.",
    );
  });

  it("POST-AC-10: held posts are noindex", () => {
    const meta = postMetadata({
      kind: "held",
      org,
      data: { ...data, moderationState: "pending" },
      viewer: { userId: "u", isAuthor: true, isMember: false },
    });
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it("POST-EC-03: plain text drops markup, code fences, images and HTML", () => {
    expect(
      plainText(
        "> quote\n\n- one\n- two\n\n```js\nalert(1)\n```\n\n![logo](x.png) <script>x</script> `code` ~~old~~\n1. item",
      ),
    ).toBe("quote one two logo x code old item");
    expect(metaDescription("a".repeat(200))).toHaveLength(155);
  });
});
