import { migrateDatabase } from "../../src/server/db/migrate";
import { assertTestDatabase, integrationDatabaseUrl } from "./database-url";

// Runs once per `vitest run` of the integration project.
export default async function setup(): Promise<void> {
  assertTestDatabase(integrationDatabaseUrl);
  await migrateDatabase(integrationDatabaseUrl);
}
