import { describe, expect, it } from "vitest";
import { safeReturnTo, signInHref } from "@/lib/return-to";

describe("safeReturnTo", () => {
  it.each(["/acme", "/acme/p/abc?x=1", "/admin/acme/settings", "/"])(
    "AUTH-EC-08: keeps same-origin path %s",
    (v) => expect(safeReturnTo(v)).toBe(v),
  );

  it.each([
    "https://evil.com",
    "http://evil.com/acme",
    "//evil.com",
    "///evil.com",
    "/\\evil.com",
    "/\\\\evil.com",
    "\\\\evil.com",
    "\\/evil.com",
    "/%2F%2Fevil.com",
    "/%2Fevil.com",
    "%2F%2Fevil.com",
    "/%5Cevil.com",
    "/%5C%5Cevil.com",
    "/acme//evil.com",
    "/\tevil.com",
    "/%09/evil.com",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,hi",
    "acme",
    " /acme",
    "",
    null,
    undefined,
    "%E0%A4%A",
  ])("AUTH-EC-08: rejects %j", (v) =>
    expect(safeReturnTo(v as string)).toBe("/"),
  );

  // Better Auth refuses callback URLs with encoded slashes/backslashes; fall
  // back to "/" so sign-in still works.
  it.each(["/acme%2Fsettings", "/acme%2fsettings", "/a%5Cb", "/a%5cb"])(
    "AUTH-EC-08: rejects encoded slash or backslash %j",
    (v) => expect(safeReturnTo(v)).toBe("/"),
  );
});

describe("signInHref", () => {
  const returnToOf = (href: string) =>
    new URL(href, "http://localhost:3000").searchParams.get("returnTo");

  it("VOTE-AC-10: a signed-out voter returns to the same board view (sort and status kept)", () => {
    const href = signInHref("/acme", "?sort=new&status=planned");
    expect(href.startsWith("/login?returnTo=")).toBe(true);
    expect(safeReturnTo(returnToOf(href))).toBe(
      "/acme?sort=new&status=planned",
    );
  });

  it("VOTE-AC-10: without a query the return path is the plain path", () => {
    expect(signInHref("/acme", "")).toBe("/login?returnTo=/acme");
    expect(safeReturnTo(returnToOf(signInHref("/acme/p/abc", "")))).toBe(
      "/acme/p/abc",
    );
  });
});
