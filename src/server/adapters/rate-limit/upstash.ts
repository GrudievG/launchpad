import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { env } from "@/lib/env";
import type { RateLimiter } from "./types";

export function createUpstashLimiter(): RateLimiter {
  const redis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL!,
    token: env.UPSTASH_REDIS_REST_TOKEN!,
  });
  const prefix = `launchpad:${env.VERCEL_ENV ?? "development"}:`;
  // One Ratelimit instance per (limit, windowSec).
  const instances = new Map<string, Ratelimit>();
  return {
    async limit(key, { limit, windowSec }) {
      const id = `${limit}/${windowSec}`;
      let rl = instances.get(id);
      if (!rl) {
        rl = new Ratelimit({
          redis,
          limiter: Ratelimit.slidingWindow(limit, `${windowSec} s`),
          prefix: prefix + id,
          // Bound the wait so a hung Redis can't hang the request.
          timeout: 2000,
        });
        instances.set(id, rl);
      }
      const { success, reason } = await rl.limit(key);
      // @upstash/ratelimit resolves { success: true, reason: "timeout" } when
      // its timeout wins; throw so callers fail closed (AUTH-EC-07, ORG-EC-11).
      if (reason === "timeout") throw new Error("Rate limiter timeout");
      return { allowed: success };
    },
  };
}
