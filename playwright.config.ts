import { defineConfig, devices } from "@playwright/test";
import { INNGEST_CLI_VERSION, INNGEST_DEV_URL } from "./e2e/helpers/inngest";

// Dummy values only; no .env file is read. Mirrors vitest.config.ts.
const env = {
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
};

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm db:migrate && pnpm build && pnpm start",
      url: "http://localhost:3000",
      timeout: 300_000,
      reuseExistingServer: !process.env.CI,
      env,
    },
    {
      // Syncs the app's /api/inngest; e2e sends events and polls runs here.
      command: `npx --yes inngest-cli@${INNGEST_CLI_VERSION} dev -u http://localhost:3000/api/inngest --no-discovery`,
      url: INNGEST_DEV_URL,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
