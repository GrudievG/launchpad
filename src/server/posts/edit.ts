import { boardTag, postTag } from "@/lib/cache-tags";
import { db } from "@/server/db/client";
import type { Post } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { ForbiddenError } from "@/server/errors";
import { moderate } from "@/server/moderation/pipeline";
import type { ModerationDeps } from "@/server/moderation/types";
import type { ActingUser } from "@/server/profiles/ensure";
import { contentVersion, lockVisiblePost, nextUpdatedAt } from "./access";
import { parseOrThrow, postContent } from "./schemas";

export const EDIT_LOCKED = "This idea can't be edited anymore.";
export const ONLY_AUTHOR_EDITS = "Only the author can edit this idea.";
export const bannedFromChanging = (orgName: string): string =>
  `You can't change ideas on the ${orgName} board.`;

/**
 * POST-AC-07: the author edits title/body; the post is re-moderated. The row
 * is locked first, so a status change or official reply committed meanwhile
 * is seen (POST-AC-08, POST-EC-14). Held posts stay editable by their author.
 */
export async function editPost(
  orgId: OrgId,
  user: ActingUser,
  publicId: string,
  input: { title: string; body: string },
  deps: ModerationDeps = { moderate },
): Promise<{ post: Post; recheck: boolean; tags: string[] }> {
  const content = parseOrThrow(postContent, input);
  const t = tenant(orgId);

  return db.transaction(async (tx) => {
    const { post, isAuthor } = await lockVisiblePost(
      tx,
      orgId,
      { publicId },
      user.id,
    );
    if (!isAuthor) throw new ForbiddenError(ONLY_AUTHOR_EDITS);

    const profile = await t.profiles.byUser(user.id, tx);
    if (profile?.bannedAt) {
      const org = await t.organization.get(tx);
      throw new ForbiddenError(bannedFromChanging(org?.name ?? ""));
    }

    if (post.status !== "open" || (await t.comments.hasOfficial(post.id, tx)))
      throw new ForbiddenError(EDIT_LOCKED);

    const updatedAt = nextUpdatedAt(post.updatedAt);
    await t.posts.update(
      post.id,
      { title: content.title, body: content.body, updatedAt },
      tx,
    );
    const decision = await deps.moderate(tx, {
      orgId,
      kind: "post",
      targetId: post.id,
      text: `${content.title}\n\n${content.body}`,
      version: contentVersion(updatedAt),
      user: { id: user.id, createdAt: user.createdAt },
    });
    // A post hidden by a human stays hidden (MOD-EC-06); the check still ran.
    const state = post.moderationState === "hidden" ? "hidden" : decision.state;
    const updated = await t.posts.update(
      post.id,
      { moderationState: state },
      tx,
    );
    return {
      post: updated,
      recheck: decision.recheck,
      tags: [boardTag(orgId), postTag(post.id)],
    };
  });
}
