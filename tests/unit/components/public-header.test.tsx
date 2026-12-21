import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  pathname: "/acme/p/abc123",
  search: "",
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/actions/auth", () => ({ signOutAction: vi.fn() }));
vi.mock("@/components/features/ViewerContext", () => ({
  useViewer: () => ({ signedIn: false }),
}));

const { PublicHeader } = await import("@/components/features/PublicHeader");

const signInHrefIn = (html: string) =>
  /href="([^"]*)"[^>]*>Sign in</.exec(html)?.[1]?.replaceAll("&amp;", "&");

describe("PublicHeader", () => {
  it("AUTH-AC-06: Sign in on a post page returns to that post page", () => {
    nav.pathname = "/acme/p/abc123";
    nav.search = "";
    const html = renderToStaticMarkup(
      <PublicHeader org={{ name: "Acme", slug: "acme" }} />,
    );
    expect(signInHrefIn(html)).toBe("/login?returnTo=/acme/p/abc123");
  });

  it("AUTH-AC-06: Sign in on a filtered board keeps the query", () => {
    nav.pathname = "/acme";
    nav.search = "sort=new&status=planned";
    const html = renderToStaticMarkup(
      <PublicHeader org={{ name: "Acme", slug: "acme" }} />,
    );
    expect(signInHrefIn(html)).toBe(
      `/login?returnTo=/acme?${encodeURIComponent("sort=new&status=planned")}`,
    );
  });
});
