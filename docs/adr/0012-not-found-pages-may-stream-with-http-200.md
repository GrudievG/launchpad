# ADR-0012: Not-found pages may stream with HTTP 200

Status: Accepted · Date: 2026-12-09

## Context
With Cache Components the static shell of a page is sent before the page's own guards run. A `notFound()` or `redirect()` in a page (or in `getAdminContext` / `loadPublicBoard`) therefore streams after the shell, and the HTTP status is already 200 (see Next's `loading.md`, "Status codes"). During M1.1 a Next Proxy (`src/proxy.ts`) was added so that unknown or non-member org URLs returned a real 404 and signed-out admin URLs a real 307. OQ-24 (ORG-EC-07) decided that a non-member sees "not found", never 403, so the existence of an org is not revealed.

## Decision
No Proxy-level 404 or redirect. Page guards render the not-found UI (Next adds `noindex` to streamed not-found pages); Server Actions return `not_found` through `defineAction`. OQ-24 is unchanged: not-found, never 403, no existence leak. The Proxy built in M1.1 (`src/proxy.ts`, `src/server/auth/route-access.ts`) was removed.

## Alternatives considered
A Proxy that checks the org slug and membership before rendering (tried in M1.1, then removed). Rejected because it adds DB queries to every public-board and admin request before any caching; duplicates the routing and access rules already in page and action guards; relies on Next's undocumented internal `/_not-found` route for the rewrite; and adds no security, since page and action guards do the protecting.

## Consequences
Crawlers drop the URLs because of `noindex`. `curl` and uptime monitors see 200 for unknown org URLs. A signed-out visitor of an admin URL gets a streamed redirect to `/login?returnTo=…`, not an HTTP 307. The page guards are now the only protection for pages, so they have unit tests (ORG-EC-05, ORG-EC-07, AUTH-AC-09).

Revisit if real status codes become a requirement, for example a public API: add a narrow Proxy for just those paths.
