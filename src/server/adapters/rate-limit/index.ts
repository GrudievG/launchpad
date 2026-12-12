import { env } from "@/lib/env";
import { createMemoryLimiter } from "./memory";
import type { RateLimiter, RateLimitOptions } from "./types";
import { createUpstashLimiter } from "./upstash";

export type { RateLimiter, RateLimitOptions } from "./types";

let override: RateLimiter | null = null;
let backend: RateLimiter | null = null;

export function setRateLimiterForTests(impl: RateLimiter | null): void {
  override = impl;
}

function current(): RateLimiter {
  if (override) return override;
  backend ??=
    env.RATE_LIMIT_BACKEND === "upstash"
      ? createUpstashLimiter()
      : createMemoryLimiter();
  return backend;
}

/** Throws if the backend fails; callers decide fail-open or fail-closed. */
export function rateLimit(
  key: string,
  opts: RateLimitOptions,
): Promise<{ allowed: boolean }> {
  return current().limit(key, opts);
}
