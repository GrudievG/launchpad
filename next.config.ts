import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// Build-time Sentry settings. next.config.ts loads before the app env can be
// validated (src/lib/env.ts needs the full runtime env), so these three are
// read from process.env here; they are declared, optional, in env.ts too.
// Source maps are uploaded only when all three are set (preview/deploy
// workflows pass them to the Build step); otherwise the upload and debug-ID
// injection are skipped and the build stays quiet.
const sentryOrg = process.env.SENTRY_ORG || undefined;
const sentryProject = process.env.SENTRY_PROJECT || undefined;
const sentryAuthToken = process.env.SENTRY_AUTH_TOKEN || undefined;
const uploadSourceMaps = !!(sentryOrg && sentryProject && sentryAuthToken);

export default withSentryConfig(nextConfig, {
  org: sentryOrg,
  project: sentryProject,
  authToken: sentryAuthToken,
  silent: !uploadSourceMaps,
  telemetry: false,
  sourcemaps: {
    upload: uploadSourceMaps,
    injectDebugIds: uploadSourceMaps,
  },
  // On Vercel builds the SDK otherwise adds a public POST /sentry-tunnel route
  // (plus a rewrite) for its managed ad-blocker tunnel, which we don't use.
  // The option is deprecated, so a non-silent build prints one notice.
  tunnelRoute: false,
});
