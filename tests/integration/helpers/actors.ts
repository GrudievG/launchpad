import { eq } from "drizzle-orm";
import { setRateLimiterForTests } from "@/server/adapters/rate-limit";
import { db } from "@/server/db/client";
import { user as userTable, type User } from "@/server/db/schema";
import { headersWith, signIn } from "./auth";

/**
 * Signs in by magic link and gives the user a stored name (magic-link users
 * start with an empty one). `name: ""` keeps it empty (POST-AC-12 cases).
 */
export async function signInAs(
  email: string,
  name = "Ann",
): Promise<{ h: Headers; user: User }> {
  const { cookies, user } = await signIn(email);
  const [row] = await db
    .update(userTable)
    .set({ name })
    .where(eq(userTable.id, user.id))
    .returning();
  return { h: headersWith(cookies), user: row };
}

/** Every limiter call says "over the limit". */
export function denyRateLimits(): void {
  setRateLimiterForTests({ limit: async () => ({ allowed: false }) });
}

export async function storedUser(id: string): Promise<User> {
  const [row] = await db.select().from(userTable).where(eq(userTable.id, id));
  return row;
}
