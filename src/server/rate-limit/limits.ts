import { reportError } from "@/server/adapters/errors";
import { rateLimit } from "@/server/adapters/rate-limit";
import { RateLimitedError } from "@/server/errors";

export const LIMITS = {
  vote: { limit: 30, windowSec: 60, message: "Too many votes, slow down" },
  post: {
    limit: 5,
    windowSec: 3600,
    message: "You're posting too fast. Try again in a little while.",
  },
  comment: {
    limit: 20,
    windowSec: 600,
    message: "You're commenting too fast. Try again in a few minutes.",
  },
} as const;

/**
 * Per-user limit (not per-org). Fail-open: a limiter failure is reported and
 * the request is allowed. Throws RateLimitedError when the limit is reached.
 */
export async function limitOrFailOpen(
  name: keyof typeof LIMITS,
  userId: string,
): Promise<void> {
  const { limit, windowSec, message } = LIMITS[name];
  let allowed: boolean;
  try {
    ({ allowed } = await rateLimit(`${name}:${userId}`, { limit, windowSec }));
  } catch (err) {
    reportError(err, { limit: name, userId });
    return;
  }
  if (!allowed) throw new RateLimitedError(message);
}
