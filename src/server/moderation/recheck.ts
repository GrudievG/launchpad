// Background re-check of content held after a classifier timeout/error
// (MOD-EC-01/02/05/06, design §5.4). Framework-free: the Inngest function in
// src/jobs/moderation-recheck.ts drives it and revalidates the tags.
import { eq } from "drizzle-orm";
import { boardTag, orgTag, postTag } from "@/lib/cache-tags";
import { reportError } from "@/server/adapters/errors";
import { sendEvent, type RecheckRequested } from "@/server/adapters/jobs";
import {
  classify,
  ModerationUnavailableError,
  type ClassifierResult,
} from "@/server/adapters/moderation";
import { counted } from "@/server/comments/access";
import { db as defaultDb, type Db } from "@/server/db/client";
import { user } from "@/server/db/schema";
import { isUuid, tenant, type OrgId, type Tenant } from "@/server/db/tenant";
import { effectiveMode, type TargetType } from "./pipeline";
import { runRules } from "./rules";
import { contentVersion, nameHashOf, nameVersion } from "./version";

export type { RecheckRequested } from "@/server/adapters/jobs";

/** Classifier budget per job attempt (no user is waiting). */
export const JOB_TIMEOUT_MS = 10_000;

/** Event id and function idempotency key (design §5.4). */
export const recheckEventId = (e: RecheckRequested): string =>
  `recheck:${e.targetType}:${e.targetId}:${e.version}`;

export const postRecheck = (
  orgId: OrgId,
  post: { id: string; updatedAt: Date },
): RecheckRequested => ({
  organizationId: orgId,
  targetType: "post",
  targetId: post.id,
  version: contentVersion(post.updatedAt),
});

export const commentRecheck = (
  orgId: OrgId,
  comment: { id: string; updatedAt: Date },
): RecheckRequested => ({
  organizationId: orgId,
  targetType: "comment",
  targetId: comment.id,
  version: contentVersion(comment.updatedAt),
});

/**
 * Profile name re-check (MOD-AC-12, design D8). `owner` is the user row as
 * stored (name + updated_at), read in the same transaction.
 */
export const profileRecheck = (
  orgId: OrgId,
  profileId: string,
  owner: { name: string; updatedAt: Date },
): RecheckRequested => ({
  organizationId: orgId,
  targetType: "profile",
  targetId: profileId,
  version: nameVersion(owner.name, owner.updatedAt),
});

/**
 * Sends the re-check event. Call it after the write's transaction commits.
 * Never throws: a failed send is reported and the content stays pending
 * (fail closed, ADR-0007).
 */
export async function enqueueRecheck(e: RecheckRequested): Promise<void> {
  try {
    await sendEvent("moderation/recheck.requested", e, {
      id: recheckEventId(e),
    });
  } catch (err) {
    reportError(err, { where: "enqueueRecheck", ...e });
  }
}

type Target = {
  type: TargetType;
  state: "published" | "pending" | "hidden";
  version: string;
  text: string;
  /** null: the author's account is gone (no new-account rule). */
  userCreatedAt: Date | null;
  /** Publishes the target; returns the cache tags to invalidate. */
  publish(): Promise<string[]>;
};

async function userById(db: Db, id: string | null) {
  if (!id) return null;
  const [row] = await db
    .select({
      name: user.name,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Loads (and with `lock`, locks — post before comment, as in the writes) the
 * target within the event's org. Null when it doesn't exist there (deleted,
 * or a forged org: MOD-EC-11) or is a deleted comment.
 */
async function loadTarget(
  db: Db,
  t: Tenant,
  orgId: OrgId,
  e: RecheckRequested,
  lock: boolean,
): Promise<Target | null> {
  if (!isUuid(e.targetId)) return null;
  switch (e.targetType) {
    case "post": {
      const post = lock
        ? await t.posts.lockForUpdate({ id: e.targetId }, db)
        : await t.posts.byId(e.targetId, db);
      if (!post) return null;
      const author = await userById(db, post.authorId);
      return {
        type: "post",
        state: post.moderationState,
        version: contentVersion(post.updatedAt),
        text: `${post.title}\n\n${post.body}`,
        userCreatedAt: author?.createdAt ?? null,
        async publish() {
          await t.posts.update(post.id, { moderationState: "published" }, db);
          // org: also clears a cached held-post miss on the post page.
          return [postTag(post.id), boardTag(orgId), orgTag(orgId)];
        },
      };
    }
    case "comment": {
      const found = await t.comments.byId(e.targetId, db);
      if (!found) return null;
      if (lock) await t.posts.lockForUpdate({ id: found.postId }, db);
      const comment = lock
        ? await t.comments.lockForUpdate(e.targetId, db)
        : found;
      if (!comment || comment.deletedAt) return null;
      const author = await userById(db, comment.authorId);
      return {
        type: "comment",
        state: comment.moderationState,
        version: contentVersion(comment.updatedAt),
        text: comment.body,
        userCreatedAt: author?.createdAt ?? null,
        async publish() {
          const updated = await t.comments.update(
            comment.id,
            { moderationState: "published" },
            db,
          );
          // comment_count counts published comments (COMMENT-AC-02, OQ-40).
          if (counted(updated) && !counted(comment))
            await t.posts.addComments(comment.postId, 1, db);
          return [postTag(comment.postId), boardTag(orgId)];
        },
      };
    }
    case "profile": {
      const profile = lock
        ? await t.profiles.lockForUpdate(e.targetId, db)
        : await t.profiles.byId(e.targetId, db);
      if (!profile) return null;
      const owner = await userById(db, profile.userId);
      if (!owner) return null;
      return {
        type: "profile",
        state: profile.nameModerationState,
        version: nameVersion(owner.name, owner.updatedAt),
        text: owner.name,
        userCreatedAt: owner.createdAt,
        async publish() {
          await t.profiles.update(
            profile.id,
            { nameModerationState: "published" },
            db,
          );
          // Names show on cached pages across the org (design §5.6).
          return [orgTag(orgId)];
        },
      };
    }
  }
}

/**
 * Still the content the result judged (MOD-EC-05). Posts and comments: the
 * exact version. Profiles: the same name (hash part only), so an unrelated
 * update of the user row doesn't strand a pending name.
 */
const sameContent = (target: Target, e: RecheckRequested): boolean =>
  target.type === "profile"
    ? nameHashOf(target.version) === nameHashOf(e.version)
    : target.version === e.version;

const applicable = (target: Target | null, e: RecheckRequested) =>
  target !== null && sameContent(target, e) && target.state === "pending";

/**
 * One job attempt (`step.run("classify-n")`): classifies the target's current
 * text. "skip" when there is nothing to decide any more (gone, stale or not
 * pending). On an unavailable classifier it logs the attempt's error row and
 * returns "error" so the job backs off and retries.
 */
export async function recheckAttempt(
  e: RecheckRequested,
  attempt: number,
): Promise<ClassifierResult | "error" | "skip"> {
  const orgId = e.organizationId as OrgId;
  if (!isUuid(orgId)) return "skip";
  const target = await loadTarget(defaultDb, tenant(orgId), orgId, e, false);
  if (!target || !applicable(target, e)) return "skip";
  try {
    return await classify(target.text, {
      timeoutMs: JOB_TIMEOUT_MS,
      phase: "job",
    });
  } catch (err) {
    if (!(err instanceof ModerationUnavailableError)) throw err;
    await applyRecheckResult(e, "error", attempt);
    return "error";
  }
}

/**
 * Logs the attempt's `openai` row (with the event's version), then publishes
 * the target only if: the result is clean, the version is still current, the
 * state is `pending`, no human hid it (MOD-EC-06), the org still moderates
 * automatically (MOD-EC-04) and the org's current rules pass.
 */
export async function applyRecheckResult(
  e: RecheckRequested,
  result: ClassifierResult | "error",
  attempt: number,
): Promise<{ published: boolean; tags: string[] }> {
  const none = { published: false, tags: [] as string[] };
  if (!isUuid(e.organizationId)) return none;
  const orgId = e.organizationId as OrgId;
  const t = tenant(orgId);

  return defaultDb.transaction(async (tx) => {
    const target = await loadTarget(tx, t, orgId, e, true);
    if (!target) return none;

    const base = {
      targetType: target.type,
      targetId: e.targetId,
      contentVersion: e.version,
    };
    await t.moderationChecks.insert(
      [
        result === "error"
          ? {
              ...base,
              provider: "openai",
              decision: "error" as const,
              flagged: false,
              error: `re-check attempt ${attempt}: classifier unavailable`,
            }
          : {
              ...base,
              provider: "openai",
              decision: result.flagged
                ? ("hold" as const)
                : ("publish" as const),
              flagged: result.flagged,
              categories: result.categories,
              scores: result.scores,
            },
      ],
      tx,
    );

    if (result === "error" || result.flagged) return none;
    if (!applicable(target, e)) return none;
    if (await t.moderationChecks.hiddenByHuman(target.type, e.targetId, tx))
      return none;
    const org = await t.organization.get(tx);
    if (!org || effectiveMode(org.moderationMode) !== "auto") return none;

    const rules = runRules({
      text: target.text,
      blocklist: org.wordBlocklist,
      userCreatedAt: target.userCreatedAt ?? new Date(0),
      now: new Date(),
    });
    if (rules.flagged) {
      await t.moderationChecks.insert(
        [
          {
            ...base,
            provider: "rules",
            decision: "hold",
            flagged: true,
            categories: Object.fromEntries(rules.reasons.map((r) => [r, true])),
          },
        ],
        tx,
      );
      return none;
    }

    return { published: true, tags: await target.publish() };
  });
}
