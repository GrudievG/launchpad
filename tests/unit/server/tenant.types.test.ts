import { describe, expect, it } from "vitest";
import { asOrgId, tenant } from "@/server/db/tenant";

describe("tenant helper guard", () => {
  it("ORG-AC-09: a tenant query cannot be built without an organization id", () => {
    // @ts-expect-error — tenant() requires an OrgId
    expect(() => tenant()).toThrow("organizationId required");
    // @ts-expect-error — a plain string is not an OrgId
    expect(() => tenant("not-branded")).toThrow("organizationId required");
    expect(() => asOrgId("")).toThrow("organizationId required");
    expect(() => asOrgId("abc")).toThrow("organizationId required");
  });
});
