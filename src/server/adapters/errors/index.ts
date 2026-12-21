import { captureToSentry, sentryActive } from "./sentry";

export type ErrorReporter = (
  err: unknown,
  context: Record<string, unknown>,
) => void;

let override: ErrorReporter | null = null;

export function setErrorReporterForTests(fn: ErrorReporter | null): void {
  override = fn;
}

function describe(err: unknown) {
  if (err instanceof Error)
    return { name: err.name, message: err.message, stack: err.stack };
  return { name: typeof err, message: String(err) };
}

/**
 * Reports an unexpected error that the caller has already handled (fail-open
 * or fail-closed). Never throws. With SENTRY_DSN set (and Sentry initialised)
 * the error goes to Sentry with the context as `extra`; otherwise, or if the
 * SDK throws, it is one structured console.error line.
 */
export function reportError(
  err: unknown,
  context: Record<string, unknown>,
): void {
  if (override) return override(err, context);
  try {
    if (sentryActive()) return captureToSentry(err, context);
  } catch {
    // Fall through to the console line.
  }
  logToConsole(err, context);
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
