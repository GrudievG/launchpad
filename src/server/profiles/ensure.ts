import type { Db } from "@/server/db/client";
import type { EndUserProfile } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";

/** The signed-in user acting on a board (session user + created_at). */
export type ActingUser = { id: string; name: string; createdAt: Date };

/**
 * Lazy end-user profile for (org, user) (VOTE-AC-07, POST-AC-04,
 * COMMENT-AC-02). A new profile starts `pending` when the user has a name
 * and the org moderates automatically: the name is checked by a re-check
 * job, never in this request (MOD-AC-12, design D8). Callers that get
 * `created: true` enqueue that job after commit.
 */
export async function ensureProfile(
  tx: Db,
  orgId: OrgId,
  user: { id: string; name: string },
): Promise<{ profile: EndUserProfile; created: boolean }> {
  const t = tenant(orgId);
  const existing = await t.profiles.byUser(user.id, tx);
  if (existing) return { profile: existing, created: false };

  const org = await t.organization.get(tx);
  const held = org?.moderationMode === "auto" && user.name.trim() !== "";
  const inserted = await t.profiles.insertIfMissing(
    { userId: user.id, nameModerationState: held ? "pending" : "published" },
    tx,
  );
  if (inserted) return { profile: inserted, created: true };

  // Lost a race with a concurrent first action; the winner's row is visible
  // once its transaction committed (the insert waited for it).
  const raced = await t.profiles.byUser(user.id, tx);
  if (!raced) throw new Error("end_user_profiles row vanished");
  return { profile: raced, created: false };
}
