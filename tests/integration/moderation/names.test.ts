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

/** The user row as stored (name + updated_at = the name's version). */
async function stored(u: U) {
  const [row] = await db
    .select({ name: userTable.name, updatedAt: userTable.updatedAt })
    .from(userTable)
    .where(eq(userTable.id, u.id));
  return row;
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

    const saved = await stored(u);
    expect(saved.name).toBe("Ann");
    const v = nameVersion("Ann", saved.updatedAt);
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
      [current.id, "profile", "rules", v],
      [current.id, "profile", "openai", v],
    ]);

    expect(await nameState(other, u)).toBe("pending");
    expect(await nameState(off, u)).toBe("published");
    expect(await nameState(hidden, u)).toBe("hidden");
    expect(r.rechecks).toEqual([profileRecheck(other.orgId, pOther.id, saved)]);
    expect(r.tags.sort()).toEqual(
      [current, other, off, hidden].map((o) => `org:${o.id}`).sort(),
    );

    // The core enqueues after commit (Task 6).
    for (const e of r.rechecks) await enqueueRecheck(e);
    expect(sent.map((e) => e.id)).toEqual([
      `recheck:profile:${pOther.id}:${v}`,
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
      profileRecheck(org.orgId, r.profileId, await stored(u)),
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
    expect(e).toEqual(profileRecheck(b.orgId, pB.id, await stored(u)));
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

  it("MOD-AC-12: saving the same name again changes nothing", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const u = await makeUser({ name: "" });
    await profileIn(b, u);
    spyClassifier();

    const first = await save(a, u, "Ann");
    // Org B's re-check publishes the name.
    expect(
      (await applyRecheckResult(first.rechecks[0], clean, 1)).published,
    ).toBe(true);
    const before = await stored(u);
    const rowsBefore = await checksFor(first.profileId);
    const classify = spyClassifier();

    const again = await save(a, u, "  Ann ");
    expect(again).toEqual({
      state: "published",
      recheck: false,
      profileId: first.profileId,
      rechecks: [],
      tags: [],
    });
    expect(classify).not.toHaveBeenCalled();
    expect(await stored(u)).toEqual(before);
    expect(await checksFor(first.profileId)).toEqual(rowsBefore);
    expect(await nameState(a, u)).toBe("published");
    expect(await nameState(b, u)).toBe("published");
  });

  it("MOD-EC-05: re-saving a previous name produces a new re-check version", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const u = await makeUser({ name: "" });
    await profileIn(b, u);
    spyClassifier();
    const sent = captureEvents();

    const first = await save(a, u, "Ann");
    const second = await save(a, u, "Bob");
    const third = await save(a, u, "Ann");

    const [e1] = first.rechecks;
    const [e2] = second.rechecks;
    const [e3] = third.rechecks;
    expect(e3.version).not.toBe(e1.version);
    for (const e of [e1, e3]) await enqueueRecheck(e);
    expect(new Set(sent.map((e) => e.id)).size).toBe(2);

    // A result about another name ("Bob") is stale; the latest save's applies.
    expect((await applyRecheckResult(e2, clean, 1)).published).toBe(false);
    expect(await nameState(b, u)).toBe("pending");
    expect((await applyRecheckResult(e3, clean, 1)).published).toBe(true);
    expect(await nameState(b, u)).toBe("published");
    // Check rows and the event use the identical version string.
    const rows = await checksFor(third.profileId);
    expect(rows.at(-1)?.contentVersion).toBe(e3.version);
    expect(e3.version).toBe(nameVersion("Ann", (await stored(u)).updatedAt));
  });

  it("MOD-EC-05: an unrelated user-row update between save and re-check doesn't make the profile re-check stale", async () => {
    const a = await makeOrg();
    const b = await makeOrg();
    const u = await makeUser({ name: "" });
    await profileIn(b, u);
    spyClassifier();

    const r = await save(a, u, "Ann");
    const [e] = r.rechecks;
    // e.g. Better Auth updates the image: updated_at moves, the name doesn't.
    await db
      .update(userTable)
      .set({
        image: "https://example.test/a.png",
        // explicit, so it can't land in the same millisecond as the save
        updatedAt: new Date(Date.now() + 1000),
      })
      .where(eq(userTable.id, u.id));
    expect(e.version).not.toBe(nameVersion("Ann", (await stored(u)).updatedAt));

    expect(await applyRecheckResult(e, clean, 1)).toEqual({
      published: true,
      tags: [`org:${b.id}`],
    });
    expect(await nameState(b, u)).toBe("published");
  });
});
