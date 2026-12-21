import type * as Sentry from "@sentry/nextjs";

// @sentry/nextjs doesn't re-export `DataCollection` (it lives in @sentry/core,
// not a direct dependency), so take it from `Sentry.init`'s options.
type DataCollection = NonNullable<
  Parameters<typeof Sentry.init>[0]["dataCollection"]
>;

// What Sentry may collect, shared by the server and browser `Sentry.init`.
// @sentry/nextjs v11 replaced `sendDefaultPii` with per-category
// `dataCollection`, whose defaults collect a lot (user info, cookies, headers,
// bodies, query params, DB query data, stack-frame variables). This is the
// equivalent of `sendDefaultPii: false` and then some: stack traces, the
// error message, the route and our own `extra` context only.
export const sentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  graphQL: { document: false, variables: false },
} satisfies DataCollection;
