import { count as sqlCount, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/server/db/client";
import {
  member,
  organization,
  user,
  type NewUser,
  type Org,
  type User,
} from "@/server/db/schema";
import { newId } from "@/server/ids";

/** Number of rows in `table`. */
export async function count(table: PgTable): Promise<number> {
  const [row] = await db.select({ n: sqlCount() }).from(table);
  return row.n;
}

/** Truncates every table in the public schema (migrations live in `drizzle`). */
export async function resetDb(): Promise<void> {
  const { rows } = await db.execute<{ tablename: string }>(
    sql`select tablename from pg_tables where schemaname = 'public'`,
  );
  if (rows.length === 0) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(", ");
  await db.execute(sql.raw(`truncate table ${list} restart identity cascade`));
}

export async function createUser(
  overrides: Partial<NewUser> = {},
): Promise<User> {
  const [row] = await db
    .insert(user)
    .values({
      name: "Test User",
      email: `user-${newId()}@example.test`,
      ...overrides,
    })
    .returning();
  return row;
}

/** Raw organization insert for tests only — app code uses createOrganization. */
export async function createOrgRow({
  slug,
  isDemo,
  ownerId,
}: {
  slug: string;
  isDemo?: boolean;
  ownerId?: string;
}): Promise<Org> {
  const [org] = await db
    .insert(organization)
    .values({ name: slug, slug, ...(isDemo === undefined ? {} : { isDemo }) })
    .returning();
  if (ownerId)
    await db
      .insert(member)
      .values({ organizationId: org.id, userId: ownerId, role: "owner" });
  return org;
}

/** Resolves once another backend waits on a lock (polls pg_stat_activity). */
export async function someoneWaitsOnALock(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    const { rows } = await db.execute<{ n: number }>(sql`
      select count(*)::int as n from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`);
    if (rows[0].n > 0) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("no backend waited on a lock");
}
