// Framework-free cores of the public board actions:
// `(headers, input) => PublicActionResult`. The "use server" wrappers in
// src/actions/{posts,votes,comments,moderation}.ts pass `await headers()`
// and apply the returned tags; integration tests call the cores directly.
//
// Re-check events are sent only after the domain call returned, i.e. after
// its transaction committed (design §5.4): a job run before the commit would
// not see the row, or would see the old version, and drop the result.
import { z } from "zod";
import { asOrgId } from "@/server/db/tenant";
import type { Org } from "@/server/db/schema";
import { ForbiddenError, ValidationError } from "@/server/errors";
import {
  BANNED_FROM_COMMENTING,
  TEAM_ONLY_OFFICIAL,
  commentBody,
} from "@/server/comments/access";
import { createComment } from "@/server/comments/create";
import { deleteComment } from "@/server/comments/delete";
import { editComment } from "@/server/comments/edit";
import {
  commentRecheck,
  enqueueRecheck,
  postRecheck,
  type RecheckRequested,
} from "@/server/moderation/recheck";
import {
  moderationSettingsInput,
  updateModerationSettings,
} from "@/server/moderation/settings";
import { bannedFromPosting, createPost } from "@/server/posts/create";
import { deletePost } from "@/server/posts/delete";
import { bannedFromChanging, editPost } from "@/server/posts/edit";
import { postBody, postTitle } from "@/server/posts/schemas";
import type { ActingUser } from "@/server/profiles/ensure";
import { displayNameField, saveDisplayName } from "@/server/profiles/set-name";
import { BANNED_FROM_VOTING, setVote } from "@/server/votes/set-vote";
import { defineAction } from "./define-action";
import { definePublicAction, type PublicCtx } from "./define-public-action";

const field =
  <K extends string>(key: K) =>
  (raw: unknown): string =>
    (raw as Record<K, string>)[key];
const orgSlugOf = field("orgSlug");
const publicIdOf = field("publicId");
const commentIdOf = field("commentId");

const idempotencyKey = z.uuid({ message: "Reload the page and try again." });

/** Sends each re-check; call only after the write's transaction committed. */
async function enqueueAll(
  events: (RecheckRequested | null | false)[],
): Promise<void> {
  for (const e of events) if (e) await enqueueRecheck(e);
}

/**
 * The acting user for a post or comment form (POST-AC-12, COMMENT-AC-09,
 * design D7). A `displayName` counts only while the stored `user.name` is
 * empty (otherwise it is ignored); then it is required, validated 1–50
 * after cleanText, and saved (and moderated per org, MOD-AC-12) in its own
 * transaction before the write. Its re-checks are sent after that commit.
 */
async function actingUser(
  ctx: PublicCtx,
  displayName: string | undefined,
): Promise<{ user: ActingUser; tags: string[] }> {
  const user = {
    id: ctx.user.id,
    name: ctx.user.name,
    createdAt: ctx.user.createdAt,
  };
  if (user.name.trim() !== "") return { user, tags: [] };

  const parsed = displayNameField.safeParse(displayName ?? "");
  if (!parsed.success)
    throw new ValidationError({ displayName: parsed.error.issues[0].message });
  const saved = await saveDisplayName(
    asOrgId(ctx.org.id),
    user.id,
    parsed.data,
  );
  await enqueueAll(saved.rechecks);
  return { user: { ...user, name: parsed.data }, tags: saved.tags };
}

const changeBan = (org: Org) => bannedFromChanging(org.name);

// ---------------------------------------------------------------- posts

export const createPostInput = z.object({
  orgSlug: z.string(),
  title: postTitle,
  body: postBody.default(""),
  idempotencyKey,
  displayName: z.string().optional(),
});
export type CreatePostInput = z.input<typeof createPostInput>;

/** POST-AC-04/12, POST-EC-07/13: create; the post page is the next stop. */
export const createPostCore = definePublicAction(
  {
    schema: createPostInput,
    slugFrom: orgSlugOf,
    limit: "post",
    banned: (org) => bannedFromPosting(org.name),
  },
  async (ctx, input) => {
    const orgId = asOrgId(ctx.org.id);
    const actor = await actingUser(ctx, input.displayName);
    const r = await createPost(orgId, actor.user, {
      title: input.title,
      body: input.body,
      idempotencyKey: input.idempotencyKey,
    });
    await enqueueAll([
      r.recheck && postRecheck(orgId, r.post),
      r.profileRecheck,
    ]);
    return {
      data: {
        publicId: r.post.publicId,
        state: r.post.moderationState,
        redirectTo: `/${ctx.org.slug}/p/${r.post.publicId}`,
      },
      tags: [...r.tags, ...actor.tags],
    };
  },
);

export const editPostInput = z.object({
  orgSlug: z.string(),
  publicId: z.string(),
  title: postTitle,
  body: postBody.default(""),
});
export type EditPostInput = z.input<typeof editPostInput>;

/**
 * POST-AC-07/08, POST-EC-16: the author edits; re-moderated. An edit spends
 * the same per-user "post" limit as creating (POST-EC-08/15).
 */
export const editPostCore = definePublicAction(
  {
    schema: editPostInput,
    slugFrom: orgSlugOf,
    post: { publicIdFrom: publicIdOf, allowHeld: "author-edit" },
    limit: "post",
    banned: changeBan,
  },
  async (ctx, input) => {
    const orgId = asOrgId(ctx.org.id);
    const r = await editPost(orgId, ctx.user, input.publicId, {
      title: input.title,
      body: input.body,
    });
    await enqueueAll([r.recheck && postRecheck(orgId, r.post)]);
    return {
      data: { publicId: r.post.publicId, state: r.post.moderationState },
      tags: r.tags,
    };
  },
);

export const deletePostInput = z.object({
  orgSlug: z.string(),
  publicId: z.string(),
});

/** POST-AC-09, POST-EC-06/16/19: the author deletes; back to the board. */
export const deletePostCore = definePublicAction(
  {
    schema: deletePostInput,
    slugFrom: orgSlugOf,
    post: { publicIdFrom: publicIdOf, allowHeld: "author-edit" },
    banned: changeBan,
  },
  async (ctx, input) => {
    const r = await deletePost(asOrgId(ctx.org.id), ctx.user, input.publicId);
    return { data: { redirectTo: `/${ctx.org.slug}` }, tags: r.tags };
  },
);

// ---------------------------------------------------------------- votes

export const setVoteInput = z.object({
  orgSlug: z.string(),
  publicId: z.string(),
  voted: z.boolean(),
});
export type SetVoteInput = z.input<typeof setVoteInput>;

/** VOTE-AC-01/02, D5: sets the desired state; idempotent on retry. */
export const setVoteCore = definePublicAction(
  {
    schema: setVoteInput,
    slugFrom: orgSlugOf,
    post: { publicIdFrom: publicIdOf, allowHeld: "none" },
    status: "vote",
    limit: "vote",
    banned: () => BANNED_FROM_VOTING,
  },
  async (ctx, input) => {
    const r = await setVote(
      asOrgId(ctx.org.id),
      ctx.user,
      input.publicId,
      input.voted,
    );
    await enqueueAll([r.profileRecheck]);
    return { data: { voted: r.voted, voteCount: r.voteCount }, tags: r.tags };
  },
);

// ------------------------------------------------------------- comments

export const createCommentInput = z.object({
  orgSlug: z.string(),
  publicId: z.string(),
  body: commentBody,
  idempotencyKey,
  official: z.boolean().default(false),
  displayName: z.string().optional(),
});
export type CreateCommentInput = z.input<typeof createCommentInput>;

/**
 * COMMENT-AC-02/03/09, COMMENT-EC-15: official replies only for members of
 * this org, per the member table (never a client field).
 */
export const createCommentCore = definePublicAction(
  {
    schema: createCommentInput,
    slugFrom: orgSlugOf,
    post: { publicIdFrom: publicIdOf, allowHeld: "none" },
    status: "comment",
    limit: "comment",
    banned: () => BANNED_FROM_COMMENTING,
  },
  async (ctx, input) => {
    const isMember = ctx.member !== null;
    if (input.official && !isMember)
      throw new ForbiddenError(TEAM_ONLY_OFFICIAL);
    const orgId = asOrgId(ctx.org.id);
    const actor = await actingUser(ctx, input.displayName);
    const r = await createComment(
      orgId,
      actor.user,
      input.publicId,
      {
        body: input.body,
        idempotencyKey: input.idempotencyKey,
        official: input.official,
      },
      { isMember },
    );
    await enqueueAll([
      r.recheck && commentRecheck(orgId, r.comment),
      r.profileRecheck,
    ]);
    return {
      data: { commentId: r.comment.id, state: r.comment.moderationState },
      tags: [...r.tags, ...actor.tags],
    };
  },
);

export const editCommentInput = z.object({
  orgSlug: z.string(),
  commentId: z.string(),
  body: commentBody,
});
export type EditCommentInput = z.input<typeof editCommentInput>;

/**
 * COMMENT-AC-04/08, COMMENT-EC-02/06: re-moderated unless official. An edit
 * spends the same per-user "comment" limit as commenting (COMMENT-EC-07).
 */
export const editCommentCore = definePublicAction(
  {
    schema: editCommentInput,
    slugFrom: orgSlugOf,
    post: { commentIdFrom: commentIdOf, allowHeld: "none" },
    status: "comment",
    limit: "comment",
    banned: () => BANNED_FROM_COMMENTING,
  },
  async (ctx, input) => {
    const orgId = asOrgId(ctx.org.id);
    const r = await editComment(orgId, ctx.user, input.commentId, input.body, {
      isMember: ctx.member !== null,
    });
    await enqueueAll([r.recheck && commentRecheck(orgId, r.comment)]);
    return {
      data: { commentId: r.comment.id, state: r.comment.moderationState },
      tags: r.tags,
    };
  },
);

export const deleteCommentInput = z.object({
  orgSlug: z.string(),
  commentId: z.string(),
});

/** COMMENT-AC-05/08, COMMENT-EC-10: soft delete; twice is a no-op. */
export const deleteCommentCore = definePublicAction(
  {
    schema: deleteCommentInput,
    slugFrom: orgSlugOf,
    post: { commentIdFrom: commentIdOf, allowHeld: "none" },
    status: "comment",
    banned: () => BANNED_FROM_COMMENTING,
  },
  async (ctx, input) => {
    const r = await deleteComment(
      asOrgId(ctx.org.id),
      ctx.user,
      input.commentId,
      { isMember: ctx.member !== null },
    );
    return { data: { deleted: true }, tags: r.tags };
  },
);

// ----------------------------------------------------- moderation settings

export const moderationSettingsActionInput = moderationSettingsInput.extend({
  orgSlug: z.string(),
});
export type ModerationSettingsActionInput = z.input<
  typeof moderationSettingsActionInput
>;

/** MOD-AC-08/11: Admin/Owner only (a member gets not_found). */
export const updateModerationSettingsCore = defineAction(
  {
    schema: moderationSettingsActionInput,
    org: { slugFrom: orgSlugOf, minRole: "admin" },
  },
  async (ctx, input) =>
    updateModerationSettings(asOrgId(ctx.org.id), {
      mode: input.mode,
      blocklist: input.blocklist,
    }),
);
