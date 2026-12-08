// `pnpm db:migrate` — applies drizzle/ migrations to DATABASE_URL.
// Only DATABASE_URL is needed, so this reads it directly instead of loading
// the full app env (src/lib/env.ts).
import { migrateDatabase } from "../src/server/db/migrate";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("db:migrate: DATABASE_URL is not set");
  process.exit(1);
}

migrateDatabase(url)
  .then(() => {
    console.log(
      `db:migrate: migrations applied to ${new URL(url).pathname.slice(1)}`,
    );
  })
  .catch((error: unknown) => {
    console.error("db:migrate: failed", error);
    process.exit(1);
  });
