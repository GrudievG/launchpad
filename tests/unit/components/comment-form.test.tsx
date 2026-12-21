import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ pathname: "/acme/p/abc123", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/actions/comments", () => ({ createCommentAction: vi.fn() }));
vi.mock("@/components/features/ViewerContext", () => ({
  useViewer: () => ({ signedIn: false }),
}));

const { CommentForm } = await import("@/components/features/CommentForm");

const hrefOf = (html: string) =>
  /href="([^"]*)"[^>]*>Sign in to comment</
    .exec(html)?.[1]
    ?.replaceAll("&amp;", "&");

describe("CommentForm (signed out)", () => {
  it("AUTH-AC-06: Sign in to comment returns to this page and its query", () => {
    nav.pathname = "/acme/p/abc123";
    nav.search = "ref=mail";
    const html = renderToStaticMarkup(
      <CommentForm slug="acme" publicId="abc123" />,
    );
    expect(hrefOf(html)).toBe(
      `/login?returnTo=/acme/p/abc123?${encodeURIComponent("ref=mail")}`,
    );
  });
});
