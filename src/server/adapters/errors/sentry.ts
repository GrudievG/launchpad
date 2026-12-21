import * as Sentry from "@sentry/nextjs";
import { env } from "@/lib/env";
import { dropConsoleBreadcrumb, scrubSentryEvent } from "@/lib/scrub-error";
import { sentryDataCollection } from "@/lib/sentry-data-collection";

/**
 * Server-side Sentry adapter. Everything is a no-op without SENTRY_DSN, so
 * local dev, CI and deployments without a Sentry project keep working.
 */

/** Called once from src/instrumentation.ts (Node.js runtime). */
export function initSentryServer(): void {
  if (!env.SENTRY_DSN) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.VERCEL_ENV ?? "development",
    dataCollection: sentryDataCollection,
    // Query params (user data) out of messages, including those reported by
    // onRequestError / captureRequestError.
    beforeSend: scrubSentryEvent,
    // Console breadcrumbs carry raw logged errors (params, pg detail).
    beforeBreadcrumb: dropConsoleBreadcrumb,
    // Errors only: no tracing (Inngest also loads OpenTelemetry).
    tracesSampleRate: 0,
  });
}

/**
 * True when events can actually be sent: a DSN is configured and the SDK was
 * initialised (scripts such as seed/recount never call initSentryServer).
 */
export function sentryActive(): boolean {
  return !!env.SENTRY_DSN && Sentry.isInitialized();
}

export function captureToSentry(
  err: unknown,
  context: Record<string, unknown>,
): void {
  Sentry.captureException(err, { extra: context });
}

/** Next.js `onRequestError` hook; no-op unless Sentry is active. */
export function captureRequestErrorToSentry(
  ...args: Parameters<typeof Sentry.captureRequestError>
): void {
  if (sentryActive()) Sentry.captureRequestError(...args);
}
