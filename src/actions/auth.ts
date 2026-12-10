"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth/auth";

/**
 * Signs the current user out and sends them to `/`.
 *
 * Documented exception to "every action: auth → membership → zod": it skips
 * those steps because there is no org, no input to validate and no session
 * to require — Better Auth's sign-out is idempotent (no session
 * cookie → it just clears cookies), so an anonymous call is harmless.
 * `nextCookies()` writes the cleared session cookie onto this response.
 */
export async function signOutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
