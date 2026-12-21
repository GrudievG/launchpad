import { revalidateTag } from "next/cache";
import { env } from "@/lib/env";
import { inngest, recheckRequested } from "@/server/adapters/jobs";
import {
  applyRecheckResult,
  recheckAttempt,
} from "@/server/moderation/recheck";

/** Sleeps between the 5 attempts: 1, 3, 10, 45 min (≈ 1 h, OQ-45). */
export const RECHECK_BACKOFF_MS = [60_000, 180_000, 600_000, 2_700_000];
export const RECHECK_ATTEMPTS = RECHECK_BACKOFF_MS.length + 1;

/**
 * MOD-EC-01/02: re-checks content held after a classifier timeout/error.
 * Each attempt is its own step (memoized, so a retry never re-classifies a
 * finished attempt); the loop stops at the first non-error result. A clean
 * result is applied with the stale/hidden/rules guards (applyRecheckResult),
 * then the public caches are invalidated. After 5 errors the content stays
 * pending for a human (M1.3).
 */
export const moderationRecheck = inngest.createFunction(
  {
    id: "moderation-recheck",
    triggers: [recheckRequested],
    // One run per target and version (the event id is the same key).
    idempotency:
      "event.data.targetType + ':' + event.data.targetId + ':' + event.data.version",
  },
  async ({ event, step }) => {
    const e = event.data;
    const scale = env.MODERATION_RECHECK_BACKOFF_SCALE ?? 1;

    let attempt = 0;
    let outcome: Awaited<ReturnType<typeof recheckAttempt>> = "error";
    while (attempt < RECHECK_ATTEMPTS) {
      if (attempt > 0)
        await step.sleep(
          `backoff-${attempt}`,
          Math.round(RECHECK_BACKOFF_MS[attempt - 1] * scale),
        );
      attempt += 1;
      const n = attempt;
      outcome = await step.run(`classify-${n}`, () => recheckAttempt(e, n));
      if (outcome !== "error") break;
    }

    if (outcome === "error")
      return { published: false, attempts: RECHECK_ATTEMPTS };
    if (outcome === "skip") return { published: false, skipped: true };

    const result = outcome;
    const applied = await step.run("apply", () =>
      applyRecheckResult(e, result, attempt),
    );
    if (applied.tags.length > 0)
      // A route handler, not an action: expire now so the next visit reads
      // fresh data (design §5.4).
      await step.run("revalidate", () => {
        for (const tag of applied.tags) revalidateTag(tag, { expire: 0 });
      });
    return applied;
  },
);
