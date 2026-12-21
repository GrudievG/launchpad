// Keeps query parameters out of error reports. Drizzle's DrizzleQueryError
// message is `Failed query: <sql>\nparams: <values>`, and the values are
// user data (titles, bodies, names, emails). Pure: shared by the console
// logger, the server Sentry init and the browser Sentry init.

const PARAMS_MARKER = "\nparams:";
// The first stack frame line after the params (an `Error.stack` string).
const STACK_FRAME = /\n\s+at /;

/**
 * Cuts everything from "\nparams:" onward. In a stack string the frames
 * after the params are kept, so the trace stays useful.
 */
export function scrubErrorText(text: string): string {
  const start = text.indexOf(PARAMS_MARKER);
  if (start === -1) return text;
  const rest = text.slice(start + PARAMS_MARKER.length);
  const frame = rest.search(STACK_FRAME);
  return frame === -1
    ? text.slice(0, start)
    : text.slice(0, start) + rest.slice(frame);
}

type ScrubbableEvent = {
  message?: string;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: { message?: string }[];
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
};

/**
 * Sentry `beforeSend`: scrubs exception values, the message and breadcrumb
 * messages, and drops `params` from `extra` and from every context. Typed
 * structurally so this module doesn't import Sentry.
 */
export function scrubSentryEvent<E extends ScrubbableEvent>(event: E): E {
  if (typeof event.message === "string")
    event.message = scrubErrorText(event.message);
  for (const ex of event.exception?.values ?? [])
    if (typeof ex.value === "string") ex.value = scrubErrorText(ex.value);
  for (const crumb of event.breadcrumbs ?? [])
    if (typeof crumb.message === "string")
      crumb.message = scrubErrorText(crumb.message);
  if (event.extra && "params" in event.extra) delete event.extra.params;
  for (const ctx of Object.values(event.contexts ?? {}))
    if (ctx && typeof ctx === "object" && "params" in ctx)
      delete (ctx as Record<string, unknown>).params;
  return event;
}
