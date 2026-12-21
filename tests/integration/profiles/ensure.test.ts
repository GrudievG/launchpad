import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { endUserProfiles } from "@/server/db/schema";
import { ensureProfile } from "@/server/profiles/ensure";
import { count } from "../helpers/db";
import { makeOrg, makeUser } from "../helpers/factories";

describe("ensureProfile", () => {
  it("MOD-AC-12: a new profile with a non-empty name in an auto org starts pending", async () => {
    const org = await makeOrg({ moderationMode: "auto" });
    const user = await makeUser({ name: "Ann" });
    const r = await db.transaction((tx) => ensureProfile(tx, org.orgId, user));
    expect(r.created).toBe(true);
    expect(r.profile).toMatchObject({
      organizationId: org.id,
      userId: user.id,
      nameModerationState: "pending",
    });
  });

  it("MOD-AC-12: an empty (or blank) name starts published", async () => {
    const org = await makeOrg({ moderationMode: "auto" });
    const user = await makeUser({ name: "  " });
    const r = await db.transaction((tx) => ensureProfile(tx, org.orgId, user));
    expect(r.profile.nameModerationState).toBe("published");
  });

  it("MOD-AC-12: an off org starts published", async () => {
    const org = await makeOrg({ moderationMode: "off" });
    const user = await makeUser({ name: "Ann" });
    const r = await db.transaction((tx) => ensureProfile(tx, org.orgId, user));
    expect(r.profile.nameModerationState).toBe("published");
  });

  it("MOD-AC-12: an existing profile is returned unchanged, also under concurrency", async () => {
    const org = await makeOrg();
    const user = await makeUser({ name: "Ann" });
    const rs = await Promise.all(
      Array.from({ length: 3 }, () =>
        db.transaction((tx) => ensureProfile(tx, org.orgId, user)),
      ),
    );
    expect(rs.filter((r) => r.created)).toHaveLength(1);
    expect(new Set(rs.map((r) => r.profile.id)).size).toBe(1);
    expect(await count(endUserProfiles)).toBe(1);
  });

  it("MOD-AC-12: each org gets its own profile", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const user = await makeUser({ name: "Ann" });
    const ra = await db.transaction((tx) => ensureProfile(tx, a.orgId, user));
    const rb = await db.transaction((tx) => ensureProfile(tx, b.orgId, user));
    expect(rb.created).toBe(true);
    expect(ra.profile.id).not.toBe(rb.profile.id);
  });
});
