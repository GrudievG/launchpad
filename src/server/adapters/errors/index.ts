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
 * or fail-closed). Never throws. M1.2: one structured console.error line;
 * the last M1.2 task swaps in Sentry.
 */
export function reportError(
  err: unknown,
  context: Record<string, unknown>,
): void {
  if (override) return override(err, context);
  const entry = { level: "error", error: describe(err) };
  let line: string;
  try {
    line = JSON.stringify({ ...entry, context });
  } catch {
    line = JSON.stringify({ ...entry, context: "[unserializable]" });
  }
  console.error(line);
}
