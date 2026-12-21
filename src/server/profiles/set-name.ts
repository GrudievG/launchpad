import { and, eq, ne } from "drizzle-orm";
import { orgTag } from "@/lib/cache-tags";
import { text } from "@/lib/text";
import { z } from "zod";
import type { RecheckRequested } from "@/server/adapters/jobs";
import { db, type Db } from "@/server/db/client";
import { endUserProfiles, organization, user } from "@/server/db/schema";
import { asOrgId, tenant, type OrgId } from "@/server/db/tenant";
import { NotFoundError } from "@/server/errors";
import { checkContent, effectiveMode } from "@/server/moderation/pipeline";
import { profileRecheck } from "@/server/moderation/recheck";
import { nameVersion } from "@/server/moderation/version";
import { nextUpdatedAt } from "@/server/posts/access";
import { parseOrThrow } from "@/server/posts/schemas";
import { ensureProfile } from "./ensure";

// Display name (OQ-84): trimmed, 1–50 characters (design §5.4, my call).
export const displayNameField = text(1, 50, {
  min: "Enter a name.",
  max: "Shorten the name to 50 characters.",
});
const displayNameInput = z.object({ displayName: displayNameField });

type NameState = "published" | "pending" | "hidden";

/**
 * Saves `user.name` and moderates it per org (MOD-AC-12, OQ-46/85, D8):
 * - the current org: its rules + one classifier call, in the request;
 * - every other org of the user that moderates automatically: `pending`,
 *   with a profile re-check returned in `rechecks`.
 *
 * Runs inside the caller's transaction, so it does not send events itself:
 * the caller passes `rechecks` to `enqueueRecheck` after commit (a job run
 * before commit would see the old name and drop the result as stale).
 * Hidden names stay hidden (MOD-EC-06). Tags: `org:{id}` for every org of
 * the user (names on cached pages, design §5.6).
 */
export async function setDisplayName(
  tx: Db,
  orgId: OrgId,
  userId: string,
  name: string,
): Promise<{
  state: NameState;
  recheck: boolean;
  profileId: string;
  rechecks: RecheckRequested[];
  tags: string[];
}> {
  const { displayName } = parseOrThrow(displayNameInput, { displayName: name });
  const t = tenant(orgId);

  // Lock the user row: concurrent saves are serialized, so each gets its
  // own updated_at (the name's version). FOR NO KEY UPDATE, not FOR UPDATE:
  // it must not conflict with the FOR KEY SHARE that a concurrent
  // end_user_profiles insert takes on user via its FK (that would deadlock
  // with our own profile insert waiting on theirs). It does conflict with
  // ensureProfile's FOR SHARE read, so a lazy profile sees the final name.
  const [current] = await tx
    .select({ name: user.name, updatedAt: user.updatedAt })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
    .for("no key update");
  if (!current) throw new NotFoundError();
  const org = await t.organization.get(tx);
  if (!org) throw new NotFoundError();

  // The same name again changes nothing: no state change, no check rows, no
  // re-checks (a repeat would reset approved names to pending). A missing
  // profile is still created lazily, with its own D8 re-check.
  if (displayName === current.name) {
    const ensured = await ensureProfile(tx, orgId, { id: userId });
    return {
      state: ensured.profile.nameModerationState,
      recheck: false,
      profileId: ensured.profile.id,
      rechecks: ensured.recheck ? [ensured.recheck] : [],
      tags: [],
    };
  }

  // Every save is a new version (nameVersion), also for a name used before.
  const savedAt = nextUpdatedAt(current.updatedAt);
  const [saved] = await tx
    .update(user)
    .set({ name: displayName, updatedAt: savedAt })
    .where(eq(user.id, userId))
    .returning({
      name: user.name,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });

  // A profile created here is checked below; its D8 re-check isn't needed.
  const { profile } = await ensureProfile(tx, orgId, { id: userId });

  const decision = await checkContent(tx, {
    orgId,
    org,
    kind: "profile",
    targetType: "profile",
    targetId: profile.id,
    text: displayName,
    version: nameVersion(saved.name, saved.updatedAt),
    userCreatedAt: saved.createdAt,
  });
  const state: NameState =
    profile.nameModerationState === "hidden" ? "hidden" : decision.state;
  await t.profiles.update(profile.id, { nameModerationState: state }, tx);

  const rechecks: RecheckRequested[] =
    decision.recheck && state === "pending"
      ? [profileRecheck(orgId, profile.id, saved)]
      : [];
  const tags = [orgTag(orgId)];

  // The user's other orgs (a per-user read across orgs; each write below
  // goes through that org's tenant helper).
  const others = await tx
    .select({
      id: endUserProfiles.id,
      organizationId: endUserProfiles.organizationId,
      state: endUserProfiles.nameModerationState,
      mode: organization.moderationMode,
    })
    .from(endUserProfiles)
    .innerJoin(
      organization,
      eq(organization.id, endUserProfiles.organizationId),
    )
    .where(
      and(
        eq(endUserProfiles.userId, userId),
        ne(endUserProfiles.organizationId, orgId),
      ),
    );
  for (const other of others) {
    const otherOrg = asOrgId(other.organizationId);
    tags.push(orgTag(otherOrg));
    // Mode off: names publish unchecked (MOD-AC-04); hidden stays hidden.
    if (effectiveMode(other.mode) === "off" || other.state === "hidden")
      continue;
    await tenant(otherOrg).profiles.update(
      other.id,
      { nameModerationState: "pending" },
      tx,
    );
    rechecks.push(profileRecheck(otherOrg, other.id, saved));
  }

  return {
    state,
    recheck: decision.recheck,
    profileId: profile.id,
    rechecks,
    tags,
  };
}

/**
 * setDisplayName in its own transaction, for a form that saves the name
 * before its post or comment (POST-AC-12, COMMENT-AC-09). The caller
 * enqueues `rechecks` after this returns (the transaction has committed).
 */
export function saveDisplayName(
  orgId: OrgId,
  userId: string,
  name: string,
): ReturnType<typeof setDisplayName> {
  return db.transaction((tx) => setDisplayName(tx, orgId, userId, name));
}
