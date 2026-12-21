import { InngestTestEngine } from "@inngest/test";
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidateTag }));

import { moderationRecheck } from "@/jobs/moderation-recheck";
import { env } from "@/lib/env";

const data = {
  organizationId: "0190e3a0-0000-7000-8000-000000000001",
  targetType: "post" as const,
  targetId: "0190e3a0-0000-7000-8000-000000000002",
  version: "1766318400000",
};
const events = [{ name: "moderation/recheck.requested", data }] as [
  { name: string; data: typeof data },
];
const clean = { flagged: false, categories: {}, scores: {} };

// The engine pauses at a sleep unless it's mocked like a step.
const sleeps = [1, 2, 3, 4].map((n) => ({
  id: `backoff-${n}`,
  handler: () => undefined,
}));
// A fresh engine per run: an engine memoizes mocked step results.
const engine = () => new InngestTestEngine({ function: moderationRecheck });

beforeEach(() => revalidateTag.mockClear());

describe("moderation-recheck job", () => {
  it("MOD-EC-01: re-check retries classify up to 5 times with 1/3/10/45 min sleeps and leaves content pending after 5 errors", async () => {
    const apply = vi.fn();
    const { ctx, result } = await engine().execute({
      events,
      steps: [
        ...[1, 2, 3, 4, 5].map((n) => ({
          id: `classify-${n}`,
          handler: () => "error",
        })),
        { id: "apply", handler: apply },
        ...sleeps,
      ],
    });

    const runIds = vi.mocked(ctx.step.run).mock.calls.map((c) => c[0]);
    expect(runIds).toEqual([
      "classify-1",
      "classify-2",
      "classify-3",
      "classify-4",
      "classify-5",
    ]);
    expect(vi.mocked(ctx.step.sleep).mock.calls).toEqual([
      ["backoff-1", 60_000],
      ["backoff-2", 180_000],
      ["backoff-3", 600_000],
      ["backoff-4", 2_700_000],
    ]);
    expect(apply).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(result).toEqual({ published: false, attempts: 5 });
  });

  it("MOD-EC-01: MODERATION_RECHECK_BACKOFF_SCALE multiplies every backoff sleep (e2e/CI only)", async () => {
    const before = env.MODERATION_RECHECK_BACKOFF_SCALE;
    env.MODERATION_RECHECK_BACKOFF_SCALE = 0.0005;
    try {
      const { ctx, result } = await engine().execute({
        events,
        steps: [
          ...[1, 2, 3, 4, 5].map((n) => ({
            id: `classify-${n}`,
            handler: () => "error",
          })),
          ...sleeps,
        ],
      });
      expect(vi.mocked(ctx.step.sleep).mock.calls).toEqual([
        ["backoff-1", 30],
        ["backoff-2", 90],
        ["backoff-3", 300],
        ["backoff-4", 1350],
      ]);
      expect(result).toEqual({ published: false, attempts: 5 });
    } finally {
      env.MODERATION_RECHECK_BACKOFF_SCALE = before;
    }
  });

  it("MOD-EC-02: re-check stops at the first clean result and applies it", async () => {
    const { ctx, result } = await engine().execute({
      events,
      steps: [
        { id: "classify-1", handler: () => "error" },
        { id: "classify-2", handler: () => clean },
        {
          id: "apply",
          handler: () => ({
            published: true,
            tags: [`post:${data.targetId}`, `board:${data.organizationId}`],
          }),
        },
        ...sleeps,
      ],
    });

    const runIds = vi.mocked(ctx.step.run).mock.calls.map((c) => c[0]);
    expect(runIds).toEqual(["classify-1", "classify-2", "apply", "revalidate"]);
    expect(vi.mocked(ctx.step.sleep).mock.calls).toEqual([
      ["backoff-1", 60_000],
    ]);
    expect(revalidateTag.mock.calls).toEqual([
      [`post:${data.targetId}`, { expire: 0 }],
      [`board:${data.organizationId}`, { expire: 0 }],
    ]);
    expect(result).toMatchObject({ published: true });
  });

  it("MOD-EC-05: a skipped target (stale, gone or no longer pending) ends the run without applying", async () => {
    const { ctx, result } = await engine().execute({
      events,
      steps: [{ id: "classify-1", handler: () => "skip" }],
    });
    const runIds = vi.mocked(ctx.step.run).mock.calls.map((c) => c[0]);
    expect(runIds).toEqual(["classify-1"]);
    expect(result).toEqual({ published: false, skipped: true });
  });

  it("MOD-EC-01: the function is idempotent per target and version", () => {
    const config = moderationRecheck["opts"] as { idempotency?: string };
    expect(config.idempotency).toBe(
      "event.data.targetType + ':' + event.data.targetId + ':' + event.data.version",
    );
    expect(moderationRecheck.id()).toBe("moderation-recheck");
  });
});
