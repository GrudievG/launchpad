import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUpstashLimiter } from "@/server/adapters/rate-limit/upstash";

// Mock the vendor clients at the module boundary; no network.
const { limitMock } = vi.hoisted(() => ({ limitMock: vi.fn() }));

vi.mock("@upstash/redis", () => ({
  Redis: class {},
}));

vi.mock("@upstash/ratelimit", () => ({
  Ratelimit: class {
    static slidingWindow(limit: number, window: string) {
      return { limit, window };
    }
    limit(key: string) {
      return limitMock(key);
    }
  },
}));

const opts = { limit: 3, windowSec: 900 };

beforeEach(() => {
  limitMock.mockReset();
});

describe("upstash rate limiter adapter", () => {
  it("maps the Upstash success flag to allowed", async () => {
    const limiter = createUpstashLimiter();
    limitMock.mockResolvedValueOnce({ success: true });
    expect(await limiter.limit("k", opts)).toEqual({ allowed: true });
    limitMock.mockResolvedValueOnce({ success: false });
    expect(await limiter.limit("k", opts)).toEqual({ allowed: false });
  });

  it("AUTH-EC-07: an Upstash timeout (resolved success:true, reason:timeout) throws instead of allowing", async () => {
    const limiter = createUpstashLimiter();
    limitMock.mockResolvedValueOnce({ success: true, reason: "timeout" });
    await expect(limiter.limit("k", opts)).rejects.toThrow(/timeout/i);
  });

  it("AUTH-EC-07: an Upstash/Redis error propagates so callers fail closed", async () => {
    const limiter = createUpstashLimiter();
    limitMock.mockRejectedValueOnce(new Error("fetch failed"));
    await expect(limiter.limit("k", opts)).rejects.toThrow("fetch failed");
  });

  it("ORG-EC-11: an Upstash timeout on the org-create window throws instead of allowing", async () => {
    const limiter = createUpstashLimiter();
    limitMock.mockResolvedValueOnce({ success: true, reason: "timeout" });
    await expect(
      limiter.limit("org-create:user:u", { limit: 5, windowSec: 86_400 }),
    ).rejects.toThrow(/timeout/i);
  });
});
