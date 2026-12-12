import { describe, expect, it } from "vitest";
import { safeReturnTo } from "@/lib/return-to";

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
