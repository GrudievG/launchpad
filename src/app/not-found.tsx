import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Not found · Launchpad",
};

/**
 * Root 404 UI: unmatched URLs, notFound() calls and the Proxy's rewrite to
 * the built-in not-found route (real HTTP 404). No request data here: it is
 * shipped with every route.
 */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground text-sm">
        This page does not exist or is no longer available.
      </p>
      <Link
        href="/"
        className="text-primary text-sm font-medium underline-offset-4 hover:underline"
      >
        Go to the home page
      </Link>
    </main>
  );
}
