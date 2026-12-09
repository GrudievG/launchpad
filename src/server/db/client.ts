import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import * as schema from "./schema";

// One pool per process; reused across dev hot reloads.
const globalForDb = globalThis as unknown as { launchpadPool?: Pool };

export const pool: Pool =
  globalForDb.launchpadPool ?? new Pool({ connectionString: env.DATABASE_URL });
if (process.env.NODE_ENV === "development") globalForDb.launchpadPool = pool;
// Vercel Fluid compute: keep the instance alive until idle clients close
// (design §4.4). No-op off Vercel (needs VERCEL_URL + VERCEL_REGION);
// attaching the same pool twice is ignored.
attachDatabasePool(pool);

export const db = drizzle({ client: pool, schema });

/** Transaction handle passed to `db.transaction(async (tx) => …)`. */
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Anything that can run a query: the pool-backed db or a transaction. */
export type Db = typeof db | Tx;
