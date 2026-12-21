import type { Instrumentation } from "next";

// Sentry on the server. Every route runs on the Node.js runtime (no Edge
// routes; proxy defaults to Node), so only that runtime is instrumented.
// The adapter is imported lazily so an Edge bundle never pulls in env.ts.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { initSentryServer } = await import("@/server/adapters/errors/sentry");
  initSentryServer();
}

// Uncaught errors in Server Components, Route Handlers and Server Actions.
// A no-op without SENTRY_DSN (Next still logs them).
export const onRequestError: Instrumentation.onRequestError = async (
  ...args
) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { captureRequestErrorToSentry } =
    await import("@/server/adapters/errors/sentry");
  captureRequestErrorToSentry(...args);
};
