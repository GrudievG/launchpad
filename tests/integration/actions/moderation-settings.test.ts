import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { updateModerationSettingsCore } from "@/actions/_lib/public-cores";
import { db } from "@/server/db/client";
import { organization } from "@/server/db/schema";
import { signInAs } from "../helpers/actors";
import { addMember, makeOrg } from "../helpers/factories";

async function orgRow(id: string) {
  const [row] = await db
    .select()
    .from(organization)
    .where(eq(organization.id, id));
  return row;
}

describe("updateModerationSettingsCore", () => {
  it("MOD-AC-08: a member gets not_found and nothing changes", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "member");
    expect(
      await updateModerationSettingsCore(h, {
        orgSlug: org.slug,
        mode: "off",
        blocklist: ["spam"],
      }),
    ).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "not_found" }),
    });
    const row = await orgRow(org.id);
    expect(row.moderationMode).toBe("auto");
    expect(row.wordBlocklist).toEqual([]);
  });

  it("MOD-AC-08: an admin saves the mode and the normalised blocklist", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "admin");
    expect(
      await updateModerationSettingsCore(h, {
        orgSlug: org.slug,
        mode: "off",
        blocklist: [" Spam ", "spam", ""],
      }),
    ).toEqual({ ok: true, data: { mode: "off", blocklist: ["spam"] } });
    const row = await orgRow(org.id);
    expect(row.moderationMode).toBe("off");
    expect(row.wordBlocklist).toEqual(["spam"]);
  });

  it("MOD-AC-11: approve_all is rejected", async () => {
    const org = await makeOrg();
    const { h, user } = await signInAs("a@x.com");
    await addMember(org, user, "owner");
    expect(
      await updateModerationSettingsCore(h, {
        orgSlug: org.slug,
        mode: "approve_all",
        blocklist: [],
      }),
    ).toEqual({
      ok: false,
      error: expect.objectContaining({
        code: "invalid",
        fieldErrors: { mode: "Choose Automatic or Off." },
      }),
    });
  });
});
