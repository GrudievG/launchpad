import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setErrorReporterForTests } from "@/server/adapters/errors";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { createMemoryLimiter } from "@/server/adapters/rate-limit/memory";
import { RateLimitedError } from "@/server/errors";
import { LIMITS, limitOrFailOpen } from "@/server/rate-limit/limits";

beforeEach(() => setRateLimiterForTests(createMemoryLimiter()));
afterEach(() => {
  setRateLimiterForTests(null);
  setErrorReporterForTests(null);
});

async function hit(name: keyof typeof LIMITS, user: string, n: number) {
  for (let i = 0; i < n; i++) await limitOrFailOpen(name, user);
}

describe("limitOrFailOpen", () => {
  it('VOTE-EC-06: the 31st vote in a minute throws RateLimitedError("Too many votes, slow down")', async () => {
    await hit("vote", "u1", 30);
    const err = await limitOrFailOpen("vote", "u1").catch((e) => e);
    expect(err).toBeInstanceOf(RateLimitedError);
    expect(err.message).toBe("Too many votes, slow down");
  });

  it("POST-EC-08: the 6th post in an hour is rejected", async () => {
    await hit("post", "u1", 5);
    await expect(limitOrFailOpen("post", "u1")).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });

  it("COMMENT-EC-07: the 21st comment in 10 minutes is rejected", async () => {
    await hit("comment", "u1", 20);
    await expect(limitOrFailOpen("comment", "u1")).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });

  it("POST-EC-15 / VOTE-EC-06 / COMMENT-EC-07: a throwing limiter allows the request and reports the error once", async () => {
    const boom = new Error("redis down");
    setRateLimiterForTests({
      limit: async () => {
        throw boom;
      },
    });
    for (const name of ["vote", "post", "comment"] as const) {
      const calls: unknown[][] = [];
      setErrorReporterForTests((...a) => void calls.push(a));
      await expect(limitOrFailOpen(name, "u1")).resolves.toBeUndefined();
      expect(calls).toEqual([[boom, { limit: name, userId: "u1" }]]);
    }
  });

  it("limits are per user across orgs", async () => {
    await hit("vote", "u1", 30);
    await expect(limitOrFailOpen("vote", "u2")).resolves.toBeUndefined();
    await expect(limitOrFailOpen("vote", "u1")).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });
});
