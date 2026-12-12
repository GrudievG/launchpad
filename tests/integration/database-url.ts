// Shared by vitest.config.ts (project env) and the integration globalSetup.
export const integrationDatabaseUrl =
  process.env.DATABASE_URL ??
  "postgres://postgres:postgres@localhost:5433/launchpad_test";

/** resetDb truncates tables, so refuse anything that isn't a *_test database. */
export function assertTestDatabase(url: string): void {
  const name = new URL(url).pathname.replace(/^\//, "");
  if (!name.endsWith("_test"))
    throw new Error(
      `Integration tests refuse to run: database "${name}" does not end with "_test". ` +
        "Point DATABASE_URL at a test database (e.g. launchpad_test).",
    );
}
