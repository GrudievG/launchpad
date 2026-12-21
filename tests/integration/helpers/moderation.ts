import { and, asc, eq } from "drizzle-orm";
import { afterEach, vi } from "vitest";
import { setErrorReporterForTests } from "@/server/adapters/errors";
import { setJobSenderForTests, type JobSender } from "@/server/adapters/jobs";
import { setClassifierForTests } from "@/server/adapters/moderation";
import { fakeClassifier } from "@/server/adapters/moderation/fake";
import { db } from "@/server/db/client";
import { comments, moderationChecks, posts } from "@/server/db/schema";

afterEach(() => {
  setClassifierForTests(null);
  setJobSenderForTests(null);
  setErrorReporterForTests(null);
});

/** The scripted fake classifier behind a spy (MOD-AC-09). */
export function spyClassifier() {
  const classify = vi.fn(fakeClassifier.classify);
  setClassifierForTests({ classify });
  return classify;
}

/** Captures sent events; `fail` makes every send throw. */
export function captureEvents(opts: { fail?: boolean } = {}) {
  const sent: Parameters<JobSender>[0][] = [];
  setJobSenderForTests(async (e) => {
    if (opts.fail) throw new Error("inngest unreachable");
    sent.push(e);
  });
  return sent;
}

export function captureErrors() {
  const reported: { err: unknown; context: Record<string, unknown> }[] = [];
  setErrorReporterForTests((err, context) => reported.push({ err, context }));
  return reported;
}

export function checksFor(targetId: string) {
  return db
    .select()
    .from(moderationChecks)
    .where(eq(moderationChecks.targetId, targetId))
    .orderBy(asc(moderationChecks.createdAt), asc(moderationChecks.id));
}

export async function postState(id: string) {
  const [row] = await db
    .select({ state: posts.moderationState, commentCount: posts.commentCount })
    .from(posts)
    .where(eq(posts.id, id));
  return row;
}

export async function commentState(id: string) {
  const [row] = await db
    .select({ state: comments.moderationState })
    .from(comments)
    .where(and(eq(comments.id, id)));
  return row.state;
}

export const version = (d: Date) => String(d.getTime());
