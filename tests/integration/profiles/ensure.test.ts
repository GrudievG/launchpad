import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { endUserProfiles, user as userTable } from "@/server/db/schema";
import { applyRecheckResult } from "@/server/moderation/recheck";
import { nameVersion } from "@/server/moderation/version";
import { ensureProfile } from "@/server/profiles/ensure";
import { count } from "../helpers/db";
import { makeOrg, makeUser } from "../helpers/factories";

const clean = { flagged: false, categories: {}, scores: {} };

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

describe("ensureProfile: D8 re-check", () => {
  it("MOD-AC-12: a new pending profile returns its re-check built from the stored name, which the job accepts as current", async () => {
    const org = await makeOrg();
    const u = await makeUser({ name: "Ann" });
    // A stale session still carries an older name.
    const session = { ...u, name: "Old name" };

    const r = await db.transaction((tx) =>
      ensureProfile(tx, org.orgId, session),
    );
    const [row] = await db
      .select({ updatedAt: userTable.updatedAt })
      .from(userTable)
      .where(eq(userTable.id, u.id));
    expect(r.recheck).toEqual({
      organizationId: org.id,
      targetType: "profile",
      targetId: r.profile.id,
      version: nameVersion("Ann", row.updatedAt),
    });
    // The job computes the same version: a clean result publishes the name.
    expect(await applyRecheckResult(r.recheck!, clean, 1)).toEqual({
      published: true,
      tags: [`org:${org.id}`],
    });
  });

  it("MOD-AC-12: no re-check for an existing, empty-name or off-org profile", async () => {
    const org = await makeOrg();
    const off = await makeOrg({ moderationMode: "off" });
    const named = await makeUser({ name: "Ann" });
    const blank = await makeUser({ name: "" });
    await db.transaction((tx) => ensureProfile(tx, org.orgId, named));
    const again = await db.transaction((tx) =>
      ensureProfile(tx, org.orgId, named),
    );
    const empty = await db.transaction((tx) =>
      ensureProfile(tx, org.orgId, blank),
    );
    const inOff = await db.transaction((tx) =>
      ensureProfile(tx, off.orgId, named),
    );
    expect([again.recheck, empty.recheck, inOff.recheck]).toEqual([
      null,
      null,
      null,
    ]);
  });
});
