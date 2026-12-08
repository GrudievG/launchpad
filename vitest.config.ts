import { tmpdir } from "node:os";
import { join } from "node:path";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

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
          include: ["tests/unit/**/*.test.ts"],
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
          // globalSetup is added in Task 4.
          env: {
            ...baseEnv,
            DATABASE_URL:
              process.env.DATABASE_URL ??
              "postgres://postgres:postgres@localhost:5433/launchpad_test",
            EMAIL_TRANSPORT: "file",
            EMAIL_OUTBOX_DIR: join(tmpdir(), `launchpad-outbox-${process.pid}`),
          },
        },
      },
    ],
  },
});
