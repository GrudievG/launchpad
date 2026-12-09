import { NotFoundError, UnauthorizedError } from "@/server/errors";
import { requireMember, requireUser } from "./guards";

export type RouteAccess = "ok" | "signed_out" | "not_found";

/**
 * Access decision for `/admin/<orgSlug>/**`, used by the Proxy so the HTTP
 * status is right (307 to login, 404) before any streaming starts. Same
 * guards as pages and actions: unknown org and non-member are both
 * "not_found" (ORG-EC-05, ORG-EC-07). Pages and actions still check again.
 */
export async function adminRouteAccess(
  headers: Headers,
  orgSlug: string,
): Promise<RouteAccess> {
  try {
    const user = await requireUser(headers);
    await requireMember(user.id, orgSlug, "member");
    return "ok";
  } catch (e) {
    if (e instanceof UnauthorizedError) return "signed_out";
    if (e instanceof NotFoundError) return "not_found";
    throw e;
  }
}
