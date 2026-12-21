import { db as defaultDb, type Db } from "@/server/db/client";
import { tenant, type OrgId } from "@/server/db/tenant";

/**
 * VOTE-AC-11: repairs drifted `posts.vote_count` of one org from the votes
 * table (anonymized votes included). Idempotent; returns the rows fixed.
 * Never touches updated_at (the moderation content version).
 */
export function recount(orgId: OrgId, db: Db = defaultDb): Promise<number> {
  return tenant(orgId).posts.recountVotes(db);
}
