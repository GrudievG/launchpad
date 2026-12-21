import { boardTag, postTag } from "@/lib/cache-tags";
import type { RecheckRequested } from "@/server/adapters/jobs";
import { db } from "@/server/db/client";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ForbiddenError } from "@/server/errors";
import { isHeld, lockVisiblePost } from "@/server/posts/access";
import { ensureProfile, type ActingUser } from "@/server/profiles/ensure";

export const VOTING_CLOSED = "Voting is closed for this idea";
export const BANNED_FROM_VOTING = "You can't vote on this board";
export const VOTING_OPENS_LATER = "Voting opens once approved";

const CLOSED_STATUSES = new Set(["closed", "shipped", "merged"]);

/**
 * Sets the user's vote to `voted` (design D5: the desired state, so retries
 * are idempotent). The post row is locked first, so status checks and
 * counter updates are serialized per post. vote_count moves only when the
 * insert (`on conflict do nothing returning`) or delete (`returning`)
 * actually changed a row (VOTE-EC-01/02).
 */
export async function setVote(
  orgId: OrgId,
  user: ActingUser,
  publicId: string,
  voted: boolean,
): Promise<{
  voted: boolean;
  voteCount: number;
  changed: boolean;
  profileCreated: boolean;
  profileId: string;
  /** D8: the new pending profile's name re-check; enqueue after commit. */
  profileRecheck: RecheckRequested | null;
  tags: string[];
}> {
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const { post } = await lockVisiblePost(tx, orgId, { publicId }, user.id);
    // Visible but held: author and members (VOTE-EC-07).
    if (isHeld(post)) throw new ForbiddenError(VOTING_OPENS_LATER);

    const {
      profile,
      created: profileCreated,
      recheck: profileRecheck,
    } = await ensureProfile(tx, orgId, user);
    if (profile.bannedAt) throw new ForbiddenError(BANNED_FROM_VOTING);
    if (CLOSED_STATUSES.has(post.status))
      throw new ForbiddenError(VOTING_CLOSED, { status: post.status });

    let voteCount = post.voteCount;
    let changed: boolean;
    if (voted) {
      changed = await t.votes.insert(post.id, user.id, tx);
      if (changed) {
        voteCount = await t.posts.addVotes(post.id, 1, tx);
        // A new explicit vote subscribes again (VOTE-AC-05, VOTE-EC-10).
        await t.subscriptions.add(post.id, user.id, tx);
      }
    } else {
      changed = await t.votes.delete(post.id, user.id, tx);
      if (changed) {
        voteCount = await t.posts.addVotes(post.id, -1, tx);
        // Authors and commenters keep their subscription (VOTE-AC-06).
        const keeps =
          post.authorId === user.id ||
          (await t.comments.idsByAuthor(post.id, user.id, tx)).length > 0;
        if (!keeps) await t.subscriptions.remove(post.id, user.id, tx);
      }
    }

    return {
      voted,
      voteCount,
      changed,
      profileCreated,
      profileId: profile.id,
      profileRecheck,
      tags: [postTag(post.id), boardTag(orgId)],
    };
  });
}
