import { eq } from "drizzle-orm";
import type { RecheckRequested } from "@/server/adapters/jobs";
import type { Db } from "@/server/db/client";
import { user as userTable, type EndUserProfile } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { profileRecheck } from "@/server/moderation/recheck";

/** The signed-in user acting on a board (session user + created_at). */
export type ActingUser = { id: string; name: string; createdAt: Date };

/**
 * Lazy end-user profile for (org, user) (VOTE-AC-07, POST-AC-04,
 * COMMENT-AC-02). A new profile starts `pending` when the user has a name
 * and the org moderates automatically: the name is checked by a re-check
 * job, never in this request (MOD-AC-12, design D8).
 *
 * The name is read from the user row inside the transaction (not the
 * session, which may be stale), and `recheck` is the ready-built profile
 * re-check for exactly that stored name — non-null only when this call
 * created a pending profile. Callers forward it and enqueue after commit.
 */
export async function ensureProfile(
  tx: Db,
  orgId: OrgId,
  user: { id: string },
): Promise<{
  profile: EndUserProfile;
  created: boolean;
  recheck: RecheckRequested | null;
}> {
  const t = tenant(orgId);
  const existing = await t.profiles.byUser(user.id, tx);
  if (existing) return { profile: existing, created: false, recheck: null };

  const [owner] = await tx
    .select({ name: userTable.name, updatedAt: userTable.updatedAt })
    .from(userTable)
    .where(eq(userTable.id, user.id))
    .limit(1)
    // FOR SHARE: waits for a name save in flight (setDisplayName holds FOR
    // NO KEY UPDATE), so the re-check below is built from the final name.
    // Doesn't conflict with FK key-share locks or other readers.
    .for("share");
  if (!owner) throw new Error("ensureProfile: user not found");

  const org = await t.organization.get(tx);
  const held = org?.moderationMode === "auto" && owner.name.trim() !== "";
  const inserted = await t.profiles.insertIfMissing(
    { userId: user.id, nameModerationState: held ? "pending" : "published" },
    tx,
  );
  if (inserted)
    return {
      profile: inserted,
      created: true,
      recheck: held ? profileRecheck(orgId, inserted.id, owner) : null,
    };

  // Lost a race with a concurrent first action; the winner's row is visible
  // once its transaction committed (the insert waited for it).
  const raced = await t.profiles.byUser(user.id, tx);
  if (!raced) throw new Error("end_user_profiles row vanished");
  return { profile: raced, created: false, recheck: null };
}
