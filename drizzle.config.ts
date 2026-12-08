import { defineConfig } from "drizzle-kit";

// `generate` and `check` need no connection; DATABASE_URL is only read by
// commands that talk to a database. Migrations are applied by
// `pnpm db:migrate` (scripts/migrate.ts), never by `drizzle-kit push`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  strict: true,
  verbose: true,
});
