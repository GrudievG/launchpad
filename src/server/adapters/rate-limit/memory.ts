import type { RateLimiter } from "./types";

/** Fixed-window in-process limiter. Dev/test only (env forbids it on Vercel). */
export function createMemoryLimiter(): RateLimiter {
  // Entries are never evicted: fine for dev/test only (env forbids memory on Vercel).
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    async limit(key, { limit, windowSec }) {
      const now = Date.now();
      const w = windows.get(key);
      if (!w || now >= w.resetAt) {
        windows.set(key, { count: 1, resetAt: now + windowSec * 1000 });
        return { allowed: limit >= 1 };
      }
      if (w.count >= limit) return { allowed: false };
      w.count += 1;
      return { allowed: true };
    },
  };
}
