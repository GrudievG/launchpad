import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { requireMember, requireUser } from "@/server/auth/guards";
import { NotFoundError, UnauthorizedError } from "@/server/errors";

/**
 * The signed-in user plus org and membership for /admin/<orgSlug>, loaded
 * from the DB on every request (ORG-AC-06). Unknown org or non-member →
 * the not-found page (ORG-EC-05/07, ADR-0012); signed out → login, back here
 * afterwards. Deduped per
 * request so the layout and the page can both call it.
 */
export const getAdminContext = cache(async (orgSlug: string) => {
  try {
    const user = await requireUser(await headers());
    const { org, member } = await requireMember(user.id, orgSlug, "member");
    return { user, org, member };
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    if (e instanceof UnauthorizedError)
      redirect(`/login?returnTo=${encodeURIComponent(`/admin/${orgSlug}`)}`);
    throw e;
  }
});
