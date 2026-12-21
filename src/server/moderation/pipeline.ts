// In-request moderation pipeline (design §5.2, ADR-0013): rules → classifier
// (2 s, only when the decision needs it) → check rows → state.
import {
  classify,
  ModerationUnavailableError,
} from "@/server/adapters/moderation";
import type { Db } from "@/server/db/client";
import type { Org } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import {
  decide,
  needsClassifier,
  needsRules,
  type DecideResult,
  type Kind,
  type Mode,
} from "./decide";
import { runRules } from "./rules";
import type { ModerateFn } from "./types";

/** MOD-AC-13: the classifier's budget inside a request. */
export const REQUEST_TIMEOUT_MS = 2000;

export type TargetType = "post" | "comment" | "profile";

/**
 * The mode the M1.2 decision table applies. `approve_all` can't be saved in
 * M1.2 (MOD-AC-11); should a row hold it, its checks follow `auto` (comments
 * and names do in that mode anyway; MOD-AC-03 is M1.3).
 */
export const effectiveMode = (m: Org["moderationMode"]): Mode =>
  m === "off" ? "off" : "auto";

/**
 * Runs the rules and (if needed) the classifier for one piece of content,
 * writes its check rows in `db` under this org (MOD-EC-11), and returns the
 * decision. `text` is passed through as data only (MOD-EC-10).
 */
export async function checkContent(
  db: Db,
  input: {
    orgId: OrgId;
    org: Pick<Org, "moderationMode" | "wordBlocklist">;
    kind: Kind;
    targetType: TargetType;
    targetId: string;
    text: string;
    version: string;
    userCreatedAt: Date;
  },
): Promise<DecideResult> {
  const mode = effectiveMode(input.org.moderationMode);
  const kind = input.kind;
  const rules = needsRules({ mode, kind })
    ? runRules({
        text: input.text,
        blocklist: input.org.wordBlocklist,
        userCreatedAt: input.userCreatedAt,
        now: new Date(),
      })
    : null;

  let classifier: Awaited<ReturnType<typeof classify>> | "error" | null = null;
  let error: string | undefined;
  if (needsClassifier({ mode, kind, rules })) {
    try {
      classifier = await classify(input.text, {
        timeoutMs: REQUEST_TIMEOUT_MS,
        phase: "request",
      });
    } catch (e) {
      if (!(e instanceof ModerationUnavailableError)) throw e;
      classifier = "error";
      error = e.message;
    }
  }

  const result = decide({ mode, kind, rules, classifier, error });
  await tenant(input.orgId).moderationChecks.insert(
    result.log.map((row) => ({
      ...row,
      targetType: input.targetType,
      targetId: input.targetId,
      contentVersion: input.version,
    })),
    db,
  );
  return result;
}

/** The real ModerateFn: the default dependency of the post/comment writes. */
export const moderate: ModerateFn = async (tx, input) => {
  const org = await tenant(input.orgId).organization.get(tx);
  if (!org) throw new Error("moderate: organization not found");
  const { state, recheck } = await checkContent(tx, {
    orgId: input.orgId,
    org,
    kind: input.kind,
    targetType: input.kind === "post" ? "post" : "comment",
    targetId: input.targetId,
    text: input.text,
    version: input.version,
    userCreatedAt: input.user.createdAt,
  });
  return { state, recheck };
};
