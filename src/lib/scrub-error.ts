// Keeps query parameters out of error reports. Drizzle's DrizzleQueryError
// message is `Failed query: <sql>\nparams: <values>`, and the values are
// user data (titles, bodies, names, emails). `util.format(err)` (what a
// console.error of the error prints) also appends an inspect block with
// `params` and the pg cause's `detail`, after the marker. Pure: shared by the
// console logger, the server Sentry init and the browser Sentry init.

const PARAMS_MARKER = "\nparams:";
const FRAME_LINE = /^\s+at \S/;

/**
 * Cuts everything from "\nparams:" to the end. Nothing after the marker is
 * kept: a param may itself look like a stack frame, and `util.format`
 * output carries params and the pg detail after the frames.
 */
export function scrubErrorText(text: string): string {
  const start = text.indexOf(PARAMS_MARKER);
  return start === -1 ? text : text.slice(0, start);
}

/**
 * For an `Error.stack` in our own console line: drops the params but keeps
 * the frame lines after them, so the trace stays useful. Only lines shaped
 * like a frame survive.
 */
export function scrubStack(stack: string): string {
  const start = stack.indexOf(PARAMS_MARKER);
  if (start === -1) return stack;
  const frames = stack
    .slice(start + PARAMS_MARKER.length)
    .split("\n")
    .filter((line) => FRAME_LINE.test(line));
  return [stack.slice(0, start), ...frames].join("\n");
}

type Crumb = {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
};

/**
 * Sentry `beforeBreadcrumb`: drops console breadcrumbs. Their `message` is
 * `util.format(...args)` and `data.arguments` the raw arguments, so an error
 * logged by Next.js, Inngest or Better Auth would carry its params. We don't
 * need them: reportError writes its own scrubbed line.
 */
export function dropConsoleBreadcrumb<B extends Crumb>(crumb: B): B | null {
  return crumb.category === "console" ? null : crumb;
}

type ScrubbableEvent = {
  message?: string;
  exception?: { values?: { value?: string }[] };
  breadcrumbs?: Crumb[];
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
};

/**
 * Sentry `beforeSend`: scrubs exception values and the message, drops any
 * console breadcrumb left and scrubs the others (message, `data.arguments`),
 * and drops `params` from `extra` and from every context. Typed
 * structurally so this module doesn't import Sentry.
 */
export function scrubSentryEvent<E extends ScrubbableEvent>(event: E): E {
  if (typeof event.message === "string")
    event.message = scrubErrorText(event.message);
  for (const ex of event.exception?.values ?? [])
    if (typeof ex.value === "string") ex.value = scrubErrorText(ex.value);
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs.filter(
      (c) => dropConsoleBreadcrumb(c) !== null,
    );
    for (const crumb of event.breadcrumbs) {
      if (typeof crumb.message === "string")
        crumb.message = scrubErrorText(crumb.message);
      if (crumb.data && "arguments" in crumb.data) delete crumb.data.arguments;
    }
  }
  if (event.extra && "params" in event.extra) delete event.extra.params;
  for (const ctx of Object.values(event.contexts ?? {}))
    if (ctx && typeof ctx === "object" && "params" in ctx)
      delete (ctx as Record<string, unknown>).params;
  return event;
}
