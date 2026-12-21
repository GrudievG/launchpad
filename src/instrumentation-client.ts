import * as Sentry from "@sentry/nextjs";
import { dropConsoleBreadcrumb, scrubSentryEvent } from "@/lib/scrub-error";
import { sentryDataCollection } from "@/lib/sentry-data-collection";

// Browser Sentry. The browser cannot import src/lib/env.ts (it validates
// server secrets), so this file is the one exception that reads env vars
// directly: Next inlines NEXT_PUBLIC_* at build time, but only for a static
// `process.env.NEXT_PUBLIC_…` access. NEXT_PUBLIC_SENTRY_DSN is the same value
// as SENTRY_DSN; unset at build time → Sentry is never initialised here.
// NEXT_PUBLIC_VERCEL_ENV is a Vercel system variable (unset locally).
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development",
    dataCollection: sentryDataCollection,
    // Query params (user data) out of error messages.
    beforeSend: scrubSentryEvent,
    // Console breadcrumbs carry raw logged errors (params, pg detail).
    beforeBreadcrumb: dropConsoleBreadcrumb,
    // Errors only: no tracing and no Session Replay.
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
  });
}

// Navigation spans; a no-op while Sentry is off or tracing is 0.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
