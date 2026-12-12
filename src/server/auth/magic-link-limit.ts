import { rateLimit } from "@/server/adapters/rate-limit";

const EMAIL_LIMIT = { limit: 3, windowSec: 15 * 60 };
const IP_LIMIT = { limit: 10, windowSec: 60 * 60 };

/** First entry of `x-forwarded-for`, trimmed; null if absent or empty. */
export function clientIp(headers: Headers | null | undefined): string | null {
  const first = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  return first ? first : null;
}

/**
 * AUTH-EC-06/07: 3 per email per 15 min and 10 per IP per hour. Fails closed:
 * any limiter error counts as "limited". `email` must already be normalised.
 */
export async function checkMagicLinkLimit(
  email: string,
  ip: string | null,
): Promise<"ok" | "limited"> {
  try {
    const byEmail = await rateLimit(`magic-link:email:${email}`, EMAIL_LIMIT);
    const byIp = await rateLimit(`magic-link:ip:${ip ?? "unknown"}`, IP_LIMIT);
    return byEmail.allowed && byIp.allowed ? "ok" : "limited";
  } catch {
    return "limited";
  }
}
