/**
 * The app server's env for e2e (playwright.config.ts). Dummy values only; no
 * .env file is read. Mirrors vitest.config.ts. e2e/helpers/fixtures.ts loads
 * the same values so its domain calls hit the same database.
 */
export const E2E_ENV = {
  DATABASE_URL:
    process.env.E2E_DATABASE_URL ??
    "postgres://postgres:postgres@localhost:5433/launchpad_e2e",
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234",
  BETTER_AUTH_URL: "http://localhost:3000",
  GITHUB_CLIENT_ID: "test-github-id",
  GITHUB_CLIENT_SECRET: "test-github-secret",
  GOOGLE_CLIENT_ID: "test-google-id",
  GOOGLE_CLIENT_SECRET: "test-google-secret",
  EMAIL_FROM: "Launchpad <noreply@example.com>",
  EMAIL_TRANSPORT: "file",
  EMAIL_OUTBOX_DIR: "test-results/outbox",
  RATE_LIMIT_BACKEND: "memory",
  MODERATION_PROVIDER: "fake",
  INNGEST_DEV: "1",
  // Shrinks the re-check backoffs (1/3/10/45 min → 30 ms … 1.35 s) in case a
  // run needs a retry. The fake classifier answers the first job attempt, so
  // the MOD-EC-01/02 e2e exercises no backoff; the schedule and this scale
  // are covered by tests/integration/jobs/moderation-recheck.test.ts.
  MODERATION_RECHECK_BACKOFF_SCALE: "0.0005",
} as const;
