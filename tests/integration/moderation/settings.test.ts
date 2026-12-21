import { describe, expect, it } from "vitest";
import { moderationChecks } from "@/server/db/schema";
import { tenant } from "@/server/db/tenant";
import { ValidationError } from "@/server/errors";
import { applyRecheckResult, postRecheck } from "@/server/moderation/recheck";
import {
  moderationSettingsInput,
  updateModerationSettings,
} from "@/server/moderation/settings";
import { createPost } from "@/server/posts/create";
import { count } from "../helpers/db";
import { makeOrg, makeUser, type TestOrg } from "../helpers/factories";
import { postState, spyClassifier } from "../helpers/moderation";

type U = Awaited<ReturnType<typeof makeUser>>;
const newPost = (org: TestOrg, user: U, title: string) =>
  createPost(org.orgId, user, {
    title,
    body: "",
    idempotencyKey: crypto.randomUUID(),
  });

describe("moderationSettingsInput", () => {
  it("MOD-AC-11: mode approve_all is rejected", () => {
    const r = moderationSettingsInput.safeParse({
      mode: "approve_all",
      blocklist: [],
    });
    expect(r.success).toBe(false);
    expect(
      moderationSettingsInput.safeParse({ mode: "auto", blocklist: [] })
        .success,
    ).toBe(true);
    expect(
      moderationSettingsInput.safeParse({ mode: "off", blocklist: [] }).success,
    ).toBe(true);
  });

  it("MOD-AC-08: the blocklist is trimmed, lowercased, de-duplicated and stripped of blanks", () => {
    expect(
      moderationSettingsInput.parse({
        mode: "auto",
        blocklist: ["  Spam ", "spam", "CASINO", "", "   ", "Ärger"],
      }),
    ).toEqual({ mode: "auto", blocklist: ["spam", "casino", "ärger"] });
  });

  it("MOD-AC-08: words over 40 characters and lists over 200 words are rejected", () => {
    expect(
      moderationSettingsInput.safeParse({
        mode: "auto",
        blocklist: ["x".repeat(41)],
      }).success,
    ).toBe(false);
    const many = Array.from({ length: 201 }, (_, i) => `w${i}`);
    expect(
      moderationSettingsInput.safeParse({ mode: "auto", blocklist: many })
        .success,
    ).toBe(false);
    expect(
      moderationSettingsInput.safeParse({
        mode: "auto",
        blocklist: many.slice(0, 200),
      }).success,
    ).toBe(true);
  });
});

describe("updateModerationSettings", () => {
  it("MOD-AC-11: approve_all is rejected by the update as well", async () => {
    const org = await makeOrg();
    await expect(
      updateModerationSettings(org.orgId, {
        mode: "approve_all" as "auto",
        blocklist: [],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect((await tenant(org.orgId).organization.get())?.moderationMode).toBe(
      "auto",
    );
  });

  it("MOD-AC-08: a blocklist change affects the next create immediately", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    spyClassifier();

    expect(
      (await newPost(org, user, "Casino night")).post.moderationState,
    ).toBe("published");
    const saved = await updateModerationSettings(org.orgId, {
      mode: "auto",
      blocklist: [" Casino "],
    });
    expect(saved).toEqual({ mode: "auto", blocklist: ["casino"] });
    expect(
      (await newPost(org, user, "Casino night")).post.moderationState,
    ).toBe("pending");
  });

  it("MOD-AC-08: switching to off affects the next create immediately", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    spyClassifier();

    await updateModerationSettings(org.orgId, { mode: "off", blocklist: [] });
    const r = await newPost(org, user, "Rude [[fake:flag]]");
    expect(r.post.moderationState).toBe("published");
    expect(await count(moderationChecks)).toBe(0);
  });

  it("MOD-EC-04: switching auto → off leaves pending content pending", async () => {
    const org = await makeOrg();
    const user = await makeUser();
    spyClassifier();
    const flagged = await newPost(org, user, "Rude [[fake:flag]]");
    const slow = await newPost(org, user, "Slow [[fake:timeout]]");

    await updateModerationSettings(org.orgId, { mode: "off", blocklist: [] });
    expect((await postState(flagged.post.id)).state).toBe("pending");
    expect((await postState(slow.post.id)).state).toBe("pending");

    // A re-check arriving after the switch doesn't publish either.
    const r = await applyRecheckResult(
      postRecheck(org.orgId, slow.post),
      { flagged: false, categories: {}, scores: {} },
      1,
    );
    expect(r.published).toBe(false);
    expect((await postState(slow.post.id)).state).toBe("pending");
  });
});
