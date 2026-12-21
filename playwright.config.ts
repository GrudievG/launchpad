import { defineConfig, devices } from "@playwright/test";
import { E2E_ENV } from "./e2e/helpers/env";
import { INNGEST_CLI_VERSION, INNGEST_DEV_URL } from "./e2e/helpers/inngest";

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
      env: E2E_ENV,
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
