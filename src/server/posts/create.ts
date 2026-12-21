import { boardTag, postTag } from "@/lib/cache-tags";
import type { RecheckRequested } from "@/server/adapters/jobs";
import { db } from "@/server/db/client";
import type { Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ConflictError, ForbiddenError, NotFoundError } from "@/server/errors";
import { moderate } from "@/server/moderation/pipeline";
import type { ModerationDeps } from "@/server/moderation/types";
import { ensureProfile, type ActingUser } from "@/server/profiles/ensure";
import { contentVersion } from "./access";
import { parseOrThrow, postContent } from "./schemas";

export const bannedFromPosting = (orgName: string): string =>
  `You can't post on the ${orgName} board. Your draft stays in this browser.`;

/**
 * POST-AC-04: in one transaction — profile (lazy), post on the default board
 * (`open`), the author's vote (VOTE-AC-04), the author's subscription, and the
 * moderation decision. Idempotent per (author, key) (POST-EC-01): a repeat
 * returns the existing post with `created: false` and runs nothing else.
 */
export async function createPost(
  orgId: OrgId,
  user: ActingUser,
  input: { title: string; body: string; idempotencyKey: string },
  deps: ModerationDeps = { moderate },
): Promise<{
  post: Post;
  created: boolean;
  recheck: boolean;
  profileCreated: boolean;
  profileId: string;
  /** D8: the new pending profile's name re-check; enqueue after commit. */
  profileRecheck: RecheckRequested | null;
  tags: string[];
}> {
  const content = parseOrThrow(postContent, input);
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const {
      profile,
      created: profileCreated,
      recheck: profileRecheck,
    } = await ensureProfile(tx, orgId, user);
    const done = (post: Post, created: boolean, recheck: boolean) => ({
      post,
      created,
      recheck,
      profileCreated,
      profileId: profile.id,
      profileRecheck,
      tags: [boardTag(orgId), postTag(post.id)],
    });

    const existing = await t.posts.byIdempotencyKey(
      user.id,
      input.idempotencyKey,
      tx,
    );
    if (existing) return done(existing, false, false);

    if (profile.bannedAt) {
      const org = await t.organization.get(tx);
      throw new ForbiddenError(bannedFromPosting(org?.name ?? ""));
    }

    const board = await t.boards.findDefault(tx);
    if (!board) throw new NotFoundError();

    const now = new Date();
    // Inserted as pending (fail closed) until moderation decides below. A
    // concurrent create with the same key waits here, then gets null.
    const inserted = await t.posts.insert(
      {
        boardId: board.id,
        authorId: user.id,
        title: content.title,
        body: content.body,
        status: "open",
        moderationState: "pending",
        voteCount: 1,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      },
      tx,
    );
    if (!inserted) {
      const winner = await t.posts.byIdempotencyKey(
        user.id,
        input.idempotencyKey,
        tx,
      );
      // Same key already used by this author in another org.
      if (!winner)
        throw new ConflictError("idempotencyKey", "Idempotency key in use");
      return done(winner, false, false);
    }

    await t.votes.insert(inserted.id, user.id, tx);
    await t.subscriptions.add(inserted.id, user.id, tx);

    const decision = await deps.moderate(tx, {
      orgId,
      kind: "post",
      targetId: inserted.id,
      text: `${content.title}\n\n${content.body}`,
      version: contentVersion(inserted.updatedAt),
      user: { id: user.id, createdAt: user.createdAt },
    });
    const post = await t.posts.update(
      inserted.id,
      { moderationState: decision.state },
      tx,
    );
    return done(post, true, decision.recheck);
  });
}
