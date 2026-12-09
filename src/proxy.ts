// Next 16 Proxy (formerly middleware); Node.js runtime by default, so it can
// reach the DB. A thin adapter: the decisions live in src/server.
//
// Why: with Cache Components the page's own guards run after the static shell
// is sent, so their notFound()/redirect() can only stream (HTTP 200). Checking
// here gives a real 404 and a real 307. Pages and Server Actions keep their
// own checks (defence in depth; Proxy is not the only boundary).
import { NextResponse, type NextRequest } from "next/server";
import {
  adminRouteAccess,
  publicRouteAccess,
  type RouteAccess,
} from "@/server/auth/route-access";
import { RESERVED_SLUGS } from "@/server/org/slug";

/** The built-in not-found route; a rewrite to it renders app/not-found as 404. */
const NOT_FOUND_PATH = "/_not-found";

function decode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/**
 * First segments the public board never claims: app routes and other
 * reserved words, Next internals (`_next`, `_not-found`) and files such as
 * favicon.ico or robots.txt (anything with a dot). The router serves these.
 */
function isReservedOrStatic(segment: string): boolean {
  return (
    RESERVED_SLUGS.has(segment) ||
    segment.startsWith("_") ||
    segment.includes(".")
  );
}

async function accessFor(request: NextRequest): Promise<RouteAccess | "pass"> {
  const [first, ...rest] = request.nextUrl.pathname.split("/").slice(1);

  // /admin/<orgSlug>/** — members only.
  // `/admin` itself is the landing page and checks the session itself.
  if (first === "admin") {
    if (rest.length === 0 || rest[0] === "") return "pass";
    const orgSlug = decode(rest[0]);
    return orgSlug === null
      ? "not_found"
      : adminRouteAccess(request.headers, orgSlug);
  }

  // /<orgSlug> and /<orgSlug>/p/<publicId> — public. `/` is the home page.
  if (!first) return "pass";
  const orgSlug = decode(first);
  if (orgSlug === null) return "not_found";
  if (isReservedOrStatic(orgSlug)) return "pass";
  if (rest.length === 0) return publicRouteAccess(orgSlug);
  if (rest.length === 2 && rest[0] === "p") {
    const publicId = decode(rest[1]);
    return publicId === null
      ? "not_found"
      : publicRouteAccess(orgSlug, publicId);
  }
  return "pass"; // not a shape the matcher sends here
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  // Server Actions POST to the page URL; they answer through defineAction
  // (not_found result) instead of an HTTP 404 or a redirect.
  if (request.method !== "GET" && request.method !== "HEAD")
    return NextResponse.next();

  const access = await accessFor(request);

  if (access === "signed_out") {
    const login = new URL("/login", request.url);
    login.searchParams.set("returnTo", request.nextUrl.pathname);
    return NextResponse.redirect(login, 307);
  }
  if (access === "not_found")
    return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url));
  return NextResponse.next();
}

export const config = {
  // `/admin` itself is handled by its page. The public patterns also match
  // reserved and static paths (e.g. /login, /favicon.ico); the proxy lets
  // those through untouched.
  matcher: [
    "/admin/:orgSlug",
    "/admin/:orgSlug/:path*",
    "/:orgSlug",
    "/:orgSlug/p/:publicId",
  ],
};
