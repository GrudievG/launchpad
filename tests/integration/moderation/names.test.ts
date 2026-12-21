import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { endUserProfiles, user as userTable } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ValidationError } from "@/server/errors";
import {
  applyRecheckResult,
  enqueueRecheck,
  profileRecheck,
} from "@/server/moderation/recheck";
import { nameVersion } from "@/server/moderation/version";
import { getPublishedPost } from "@/server/posts/read";
import { setDisplayName } from "@/server/profiles/set-name";
import {
  makeOrg,
  makePost,
  makeUser,
  type TestOrg,
} from "../helpers/factories";
import { captureEvents, checksFor, spyClassifier } from "../helpers/moderation";

type U = Awaited<ReturnType<typeof makeUser>>;
const clean = { flagged: false, categories: {}, scores: {} };

async function profileIn(
  org: TestOrg,
  u: U,
  state: "published" | "pending" | "hidden" = "published",
) {
  const [row] = await db
    .insert(endUserProfiles)
    .values({
      organizationId: org.id,
      userId: u.id,
      nameModerationState: state,
    })
    .returning();
  return row;
}

async function nameState(org: TestOrg, u: U) {
  const [row] = await db
    .select({ state: endUserProfiles.nameModerationState })
    .from(endUserProfiles)
    .where(
      and(
        eq(endUserProfiles.organizationId, org.id),
        eq(endUserProfiles.userId, u.id),
      ),
    );
  return row?.state;
}

const save = (org: TestOrg, u: U, name: string) =>
  db.transaction((tx) => setDisplayName(tx, org.orgId, u.id, name));

describe("setDisplayName", () => {
  it("MOD-AC-12: checks the current org in the request, sets the other orgs pending and returns one re-check each", async () => {
    const current = await makeOrg();
    const other = await makeOrg();
    const off = await makeOrg({ moderationMode: "off" });
    const hidden = await makeOrg();
    const u = await makeUser({ name: "" });
    const pOther = await profileIn(other, u);
    await profileIn(off, u);
    await profileIn(hidden, u, "hidden");
    const classify = spyClassifier();
    const sent = captureEvents();

    const r = await save(current, u, "  Ann  ");

    const [saved] = await db
      .select({ name: userTable.name })
      .from(userTable)
      .where(eq(userTable.id, u.id));
    expect(saved.name).toBe("Ann");
    expect(classify).toHaveBeenCalledExactlyOnceWith("Ann", {
      timeoutMs: 2000,
      phase: "request",
    });
    expect(r.state).toBe("published");
    expect(await nameState(current, u)).toBe("published");

    const rows = await checksFor(r.profileId);
    expect(
      rows.map((x) => [
        x.organizationId,
        x.targetType,
        x.provider,
        x.contentVersion,
      ]),
    ).toEqual([
      [current.id, "profile", "rules", nameVersion("Ann")],
      [current.id, "profile", "openai", nameVersion("Ann")],
    ]);

    expect(await nameState(other, u)).toBe("pending");
    expect(await nameState(off, u)).toBe("published");
    expect(await nameState(hidden, u)).toBe("hidden");
    expect(r.rechecks).toEqual([profileRecheck(other.orgId, pOther.id, "Ann")]);
    expect(r.tags.sort()).toEqual(
      [current, other, off, hidden].map((o) => `org:${o.id}`).sort(),
    );

    // The core enqueues after commit (Task 6).
    for (const e of r.rechecks) await enqueueRecheck(e);
    expect(sent.map((e) => e.id)).toEqual([
      `recheck:profile:${pOther.id}:${nameVersion("Ann")}`,
    ]);
  });

  it('MOD-AC-12: a flagged name shows as "Anonymous user" in that org only', async () => {
    const a = await makeOrg();
    const b = await makeOrg({ moderationMode: "off" });
    const u = await makeUser({ name: "" });
    await profileIn(b, u);
    const postA = await makePost(a, u);
    const postB = await makePost(b, u);
    spyClassifier();

    const r = await save(a, u, "Rude [[fake:flag]]");
    expect(r.state).toBe("pending");
    expect(r.rechecks).toEqual([]);
    expect((await getPublishedPost(a.orgId, postA.publicId))?.authorName).toBe(
      "Anonymous user",
    );
    expect((await getPublishedPost(b.orgId, postB.publicId))?.authorName).toBe(
      "Rude [[fake:flag]]",
    );
  });

  it("MOD-AC-12: a classifier timeout holds the name and returns a re-check for the current org", async () => {
    const org = await makeOrg();
    const u = await makeUser({ name: "" });
    spyClassifier();

    const r = await save(org, u, "Ann [[fake:timeout]]");
    expect(r.state).toBe("pending");
    expect(r.rechecks).toEqual([
      profileRecheck(org.orgId, r.profileId, "Ann [[fake:timeout]]"),
    ]);
  });

  it("MOD-AC-12: an empty or over-long name is rejected", async () => {
    const org = await makeOrg();
    const u = await makeUser({ name: "" });
    spyClassifier();
    await expect(save(org, u, "   ")).rejects.toBeInstanceOf(ValidationError);
    await expect(save(org, u, "x".repeat(51))).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("MOD-EC-07: a name flagged in one org stays held there while another org publishes it after its re-check", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const u = await makeUser({ name: "" });
    await db
      .update(userTable)
      .set({ createdAt: new Date(Date.now() - 48 * 3_600_000) })
      .where(eq(userTable.id, u.id));
    const pB = await profileIn(b, u);
    // Org A blocks the word; org B doesn't.
    await tenant(a.orgId).organization.update({ wordBlocklist: ["bob"] });
    spyClassifier();

    const r = await save(a, u, "Bob");
    expect(r.state).toBe("pending");
    expect(await nameState(b, u)).toBe("pending");

    const [e] = r.rechecks;
    expect(e).toEqual(profileRecheck(b.orgId, pB.id, "Bob"));
    const applied = await applyRecheckResult(e, clean, 1);
    expect(applied).toEqual({ published: true, tags: [`org:${b.id}`] });
    expect(await nameState(b, u)).toBe("published");
    expect(await nameState(a, u)).toBe("pending");
  });

  it("MOD-EC-05: a profile re-check for a name changed meanwhile is ignored", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const u = await makeUser({ name: "" });
    await profileIn(b, u);
    spyClassifier();

    const first = await save(a, u, "Ann");
    await save(a, u, "Annie");
    const r = await applyRecheckResult(first.rechecks[0], clean, 1);
    expect(r.published).toBe(false);
    expect(await nameState(b, u)).toBe("pending");
  });
});
