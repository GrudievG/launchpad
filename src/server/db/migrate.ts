import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

/**
 * Applies the SQL migrations in `drizzle/` to the given database. Takes the
 * connection string explicitly so scripts and the test harness don't need the
 * full app env.
 */
export async function migrateDatabase(
  connectionString: string,
  migrationsFolder = "./drizzle",
): Promise<void> {
  const pool = new Pool({ connectionString, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
