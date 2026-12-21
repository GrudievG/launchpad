import { scrubErrorText, scrubStack } from "@/lib/scrub-error";
import { captureToSentry, sentryActive } from "./sentry";

export type ErrorReporter = (
  err: unknown,
  context: Record<string, unknown>,
) => void;

let override: ErrorReporter | null = null;

export function setErrorReporterForTests(fn: ErrorReporter | null): void {
  override = fn;
}

// Messages and stacks are scrubbed: a DrizzleQueryError carries the query
// params (user data) in both.
function describe(err: unknown) {
  if (err instanceof Error)
    return {
      name: err.name,
      message: scrubErrorText(err.message),
      stack: err.stack === undefined ? undefined : scrubStack(err.stack),
    };
  return { name: typeof err, message: scrubErrorText(String(err)) };
}

/**
 * Reports an unexpected error that the caller has already handled (fail-open
 * or fail-closed). Never throws. Always writes one structured console.error
 * line; with SENTRY_DSN set (and Sentry initialised) it also goes to Sentry
 * with the context as `extra`.
 */
export function reportError(
  err: unknown,
  context: Record<string, unknown>,
): void {
  if (override) return override(err, context);
  // Always logged, so Vercel logs keep every error even during a Sentry outage.
  logToConsole(err, context);
  try {
    if (sentryActive()) captureToSentry(err, context);
  } catch {
    // The console line above already has it.
  }
}

function logToConsole(err: unknown, context: Record<string, unknown>): void {
  const entry = { level: "error", error: describe(err) };
  let line: string;
  try {
    line = JSON.stringify({ ...entry, context });
  } catch {
    line = JSON.stringify({ ...entry, context: "[unserializable]" });
  }
  console.error(line);
}
