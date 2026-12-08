import { afterEach, describe, expect, it, vi } from "vitest";
import {
  rateLimit,
  setRateLimiterForTests,
} from "@/server/adapters/rate-limit";
import { createMemoryLimiter } from "@/server/adapters/rate-limit/memory";

const opts = { limit: 3, windowSec: 900 };

afterEach(() => {
  vi.useRealTimers();
  setRateLimiterForTests(null);
});

describe("rate limit adapter", () => {
  it("memory limiter allows `limit` calls per window then refuses", async () => {
    const memory = createMemoryLimiter();
    for (let i = 0; i < 3; i++)
      expect((await memory.limit("k", opts)).allowed).toBe(true);
    expect((await memory.limit("k", opts)).allowed).toBe(false);
    expect((await memory.limit("other", opts)).allowed).toBe(true);
  });

  it("memory limiter resets after the window", async () => {
    vi.useFakeTimers();
    const memory = createMemoryLimiter();
    for (let i = 0; i < 3; i++) await memory.limit("k", opts);
    expect((await memory.limit("k", opts)).allowed).toBe(false);
    vi.advanceTimersByTime(900_001);
    expect((await memory.limit("k", opts)).allowed).toBe(true);
  });

  it("setRateLimiterForTests overrides the backend", async () => {
    setRateLimiterForTests({ limit: async () => ({ allowed: false }) });
    expect(await rateLimit("k", opts)).toEqual({ allowed: false });
  });

  it("rateLimit propagates backend errors", async () => {
    setRateLimiterForTests({
      limit: async () => {
        throw new Error("down");
      },
    });
    await expect(rateLimit("k", opts)).rejects.toThrow("down");
  });

  it("rateLimit uses the memory backend by default in tests", async () => {
    const o = { limit: 2, windowSec: 60 };
    expect((await rateLimit("default-k", o)).allowed).toBe(true);
    expect((await rateLimit("default-k", o)).allowed).toBe(true);
    expect((await rateLimit("default-k", o)).allowed).toBe(false);
  });
});
