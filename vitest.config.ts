import { tmpdir } from "node:os";
import { join } from "node:path";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";
import { integrationDatabaseUrl } from "./tests/integration/database-url";

// Dummy values only; no .env file is read.
const baseEnv = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-1234",
  BETTER_AUTH_URL: "http://localhost:3000",
  GITHUB_CLIENT_ID: "test-github-id",
  GITHUB_CLIENT_SECRET: "test-github-secret",
  GOOGLE_CLIENT_ID: "test-google-id",
  GOOGLE_CLIENT_SECRET: "test-google-secret",
  EMAIL_FROM: "Launchpad <noreply@example.com>",
  RATE_LIMIT_BACKEND: "memory",
  MODERATION_PROVIDER: "fake",
  INNGEST_DEV: "1",
};

export default defineConfig({
  test: {
    // The integration project has no files until Task 4.
    passWithNoTests: true,
    projects: [
      {
        plugins: [tsconfigPaths()],
        test: {
          name: "unit",
          environment: "node",
          include: ["tests/unit/**/*.test.{ts,tsx}"],
          env: {
            ...baseEnv,
            DATABASE_URL: "postgres://test:test@localhost:5433/unit",
            EMAIL_TRANSPORT: "console",
          },
        },
      },
      {
        plugins: [tsconfigPaths()],
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          fileParallelism: false,
          // Refuses non-*_test databases, then applies migrations once.
          globalSetup: ["tests/integration/global-setup.ts"],
          setupFiles: ["tests/integration/setup.ts"],
          env: {
            ...baseEnv,
            DATABASE_URL: integrationDatabaseUrl,
            EMAIL_TRANSPORT: "file",
            EMAIL_OUTBOX_DIR: join(tmpdir(), `launchpad-outbox-${process.pid}`),
          },
        },
      },
    ],
  },
});
