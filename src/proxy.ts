// Next 16 Proxy (formerly middleware); Node.js runtime by default, so it can
// reach the DB. A thin adapter: the decisions live in src/server.
//
// Why: with Cache Components the page's own guards run after the static shell
// is sent, so their notFound()/redirect() can only stream (HTTP 200). Checking
// here gives a real 404 and a real 307. Pages and Server Actions keep their
// own checks (defence in depth; Proxy is not the only boundary).
import { NextResponse, type NextRequest } from "next/server";
import { adminRouteAccess } from "@/server/auth/route-access";

/** The built-in not-found route; a rewrite to it renders app/not-found as 404. */
const NOT_FOUND_PATH = "/_not-found";

function orgSlugOf(pathname: string): string | null {
  const segment = /^\/admin\/([^/]+)/.exec(pathname)?.[1];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // Server Actions POST to the page URL; they answer through defineAction
  // (not_found result) instead of an HTTP 404 or a redirect.
  if (request.method !== "GET" && request.method !== "HEAD")
    return NextResponse.next();

  const { pathname } = request.nextUrl;
  const orgSlug = orgSlugOf(pathname);
  const access =
    orgSlug === null
      ? "not_found"
      : await adminRouteAccess(request.headers, orgSlug);

  if (access === "signed_out") {
    const login = new URL("/login", request.url);
    login.searchParams.set("returnTo", pathname);
    return NextResponse.redirect(login, 307);
  }
  if (access === "not_found")
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  return NextResponse.next();
}

export const config = {
  // `/admin` itself is handled by its page. Task 14 adds the public board.
  matcher: ["/admin/:orgSlug", "/admin/:orgSlug/:path*"],
};
