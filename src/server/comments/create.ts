import { boardTag, postTag } from "@/lib/cache-tags";
import type { RecheckRequested } from "@/server/adapters/jobs";
import { db } from "@/server/db/client";
import type { Comment } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ConflictError, ForbiddenError } from "@/server/errors";
import { moderate } from "@/server/moderation/pipeline";
import type { ModerationDeps } from "@/server/moderation/types";
import { contentVersion } from "@/server/posts/access";
import { parseOrThrow } from "@/server/posts/schemas";
import { ensureProfile, type ActingUser } from "@/server/profiles/ensure";
import {
  BANNED_FROM_COMMENTING,
  TEAM_ONLY_OFFICIAL,
  commentInput,
  counted,
  lockCommentablePost,
} from "./access";

/**
 * COMMENT-AC-02/03: in one transaction — profile (lazy), the comment, its
 * moderation decision (official replies: kind `official`), comment_count if
 * published, and the commenter's subscription (also after an unsubscribe).
 * Idempotent per (author, key) (COMMENT-EC-08).
 */
export async function createComment(
  orgId: OrgId,
  user: ActingUser,
  publicId: string,
  input: { body: string; idempotencyKey: string; official: boolean },
  viewer: { isMember: boolean },
  deps: ModerationDeps = { moderate },
): Promise<{
  comment: Comment;
  created: boolean;
  recheck: boolean;
  profileCreated: boolean;
  profileId: string;
  /** D8: the new pending profile's name re-check; enqueue after commit. */
  profileRecheck: RecheckRequested | null;
  tags: string[];
}> {
  const { body } = parseOrThrow(commentInput, input);
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const post = await lockCommentablePost(
      tx,
      orgId,
      { publicId },
      user.id,
      viewer.isMember,
    );
    const {
      profile,
      created: profileCreated,
      recheck: profileRecheck,
    } = await ensureProfile(tx, orgId, user);
    if (profile.bannedAt) throw new ForbiddenError(BANNED_FROM_COMMENTING);
    if (input.official && !viewer.isMember)
      throw new ForbiddenError(TEAM_ONLY_OFFICIAL);

    const done = (comment: Comment, created: boolean, recheck: boolean) => ({
      comment,
      created,
      recheck,
      profileCreated,
      profileId: profile.id,
      profileRecheck,
      tags: [postTag(post.id), boardTag(orgId)],
    });

    const now = new Date();
    // Inserted as pending (fail closed) until moderation decides below.
    const inserted = await t.comments.insert(
      {
        postId: post.id,
        authorId: user.id,
        body,
        isOfficial: input.official,
        moderationState: "pending",
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      },
      tx,
    );
    if (!inserted) {
      const existing = await t.comments.byIdempotencyKey(
        user.id,
        input.idempotencyKey,
        tx,
      );
      if (!existing || existing.postId !== post.id)
        throw new ConflictError("idempotencyKey", "Idempotency key in use");
      return done(existing, false, false);
    }

    const decision = await deps.moderate(tx, {
      orgId,
      kind: input.official ? "official" : "comment",
      targetId: inserted.id,
      text: body,
      version: contentVersion(inserted.updatedAt),
      user: { id: user.id, createdAt: user.createdAt },
    });
    const comment = await t.comments.update(
      inserted.id,
      { moderationState: decision.state },
      tx,
    );
    if (counted(comment)) await t.posts.addComments(post.id, 1, tx);
    await t.subscriptions.add(post.id, user.id, tx);
    return done(comment, true, decision.recheck);
  });
}
