import { slugFormatError } from "@/lib/suggest-slug";
import { NotFoundError, UnauthorizedError } from "@/server/errors";
import { getPublicBoard, getPublicPost } from "@/server/org/queries";
import { RESERVED_SLUGS } from "@/server/org/slug";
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

export type PublicRouteAccess = "ok" | "not_found";

/**
 * Access decision for the public `/<orgSlug>` and `/<orgSlug>/p/<publicId>`,
 * used by the Proxy so a miss is a real 404. Anyone may view a public board
 * (ORG-AC-04); no session is read. A malformed or reserved slug, an unknown
 * org and an org without a default board are all "not_found" (ORG-EC-05).
 * Every post id is "not_found" in M1.1 (ORG-EC-06); M1.2 extends
 * getPublicPost. The pages still check again.
 */
export async function publicRouteAccess(
  orgSlug: string,
  publicId?: string,
): Promise<PublicRouteAccess> {
  if (slugFormatError(orgSlug) !== null || RESERVED_SLUGS.has(orgSlug))
    return "not_found";
  try {
    if (publicId === undefined) await getPublicBoard(orgSlug);
    else await getPublicPost(orgSlug, publicId);
    return "ok";
  } catch (e) {
    if (e instanceof NotFoundError) return "not_found";
    throw e;
  }
}
