import { describe, expect, it } from "vitest";
import { hasRole } from "@/server/auth/roles";

describe("roles", () => {
  it("hasRole orders owner > admin > member", () => {
    expect(hasRole("owner", "admin")).toBe(true);
    expect(hasRole("admin", "admin")).toBe(true);
    expect(hasRole("member", "admin")).toBe(false);
    expect(hasRole("admin", "owner")).toBe(false);
    expect(hasRole("weird", "member")).toBe(false);
  });
});
