import { boardTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import type { Comment } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ForbiddenError } from "@/server/errors";
import { moderate } from "@/server/moderation/pipeline";
import type { ModerationDeps } from "@/server/moderation/types";
import { contentVersion, nextUpdatedAt } from "@/server/posts/access";
import { parseOrThrow } from "@/server/posts/schemas";
import type { ActingUser } from "@/server/profiles/ensure";
import {
  COMMENT_DELETED,
  commentInput,
  counted,
  lockChangeableComment,
} from "./access";

/**
 * COMMENT-AC-04: the author edits; the comment is re-moderated
 * (COMMENT-EC-02). Official replies are edited by any member without
 * re-moderation (COMMENT-AC-08). comment_count follows the state change.
 */
export async function editComment(
  orgId: OrgId,
  user: ActingUser,
  commentId: string,
  body: string,
  viewer: { isMember: boolean },
  deps: ModerationDeps = { moderate },
): Promise<{ comment: Comment; recheck: boolean; tags: string[] }> {
  const parsed = parseOrThrow(commentInput, { body });
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const { comment, post } = await lockChangeableComment(
      tx,
      orgId,
      user.id,
      commentId,
      viewer,
    );
    if (comment.deletedAt) throw new ForbiddenError(COMMENT_DELETED);

    const updatedAt = nextUpdatedAt(comment.updatedAt);
    let state = comment.moderationState;
    let recheck = false;
    if (!comment.isOfficial) {
      const decision = await deps.moderate(tx, {
        orgId,
        kind: "comment",
        targetId: comment.id,
        text: parsed.body,
        version: contentVersion(updatedAt),
        user: { id: user.id, createdAt: user.createdAt },
      });
      // Hidden by a human stays hidden (MOD-EC-06).
      if (state !== "hidden") state = decision.state;
      recheck = decision.recheck;
    }

    const updated = await t.comments.update(
      comment.id,
      { body: parsed.body, updatedAt, moderationState: state },
      tx,
    );
    const delta = Number(counted(updated)) - Number(counted(comment));
    if (delta !== 0) await t.posts.addComments(post.id, delta, tx);

    return {
      comment: updated,
      recheck,
      tags: [postTag(post.id), boardTag(orgId)],
    };
  });
}
