export type RateLimitOptions = { limit: number; windowSec: number };

export type RateLimiter = {
  limit(key: string, opts: RateLimitOptions): Promise<{ allowed: boolean }>;
};
