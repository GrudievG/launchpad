import type { z } from "zod";
import { requireUser, type SessionUser } from "@/server/auth/guards";
import { hasRole } from "@/server/auth/roles";
import {
  findTargetPost,
  loadBoardViewer,
  userCreatedAt,
} from "@/server/board/public-context";
import { COMMENTS_CLOSED, COMMENTS_OPEN_LATER } from "@/server/comments/access";
import type { EndUserProfile, Member, Org, Post } from "@/server/db/schema";
import {
  DomainError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "@/server/errors";
import { isHeld } from "@/server/posts/access";
import { LIMITS, limitOrFailOpen } from "@/server/rate-limit/limits";
import { VOTING_CLOSED, VOTING_OPENS_LATER } from "@/server/votes/set-vote";
import { fieldErrorsOf, toResult, type ActionResult } from "./define-action";

/** What a public action's handler gets; every field comes from the DB. */
export type PublicCtx = {
  user: SessionUser & { createdAt: Date };
  org: Org;
  /**
   * The viewer's membership in this org (member table), if any. A row whose
   * role is not a known role counts as no membership (hasRole, as in
   * src/server/board/viewer.ts).
   */
  member: Member | null;
  profile: EndUserProfile | null;
  /** The targeted post, for post- and comment-scoped actions. */
  post: Post | null;
  headers: Headers;
  /**
   * Registers cache tags of a write that already committed in its own
   * transaction (a saved display name). They are returned with the result
   * even when the handler then fails, so applyTags still expires them.
   */
  keepTags: (tags: string[]) => void;
};

/**
 * The cores never call next/*: they return the cache tags to invalidate,
 * and the "use server" wrapper applies them (applyTags). On failure only
 * the tags registered with `ctx.keepTags` (usually `[]`).
 */
export type PublicActionResult<T> = ActionResult<T> & { tags: string[] };

type Raw = (raw: unknown) => string;

export type PublicActionOpts<S extends z.ZodType> = {
  schema: S;
  slugFrom: Raw;
  /** Post-scoped actions: the post by public id, or a comment's post. */
  post?: {
    publicIdFrom?: Raw;
    commentIdFrom?: Raw;
    /**
     * "none": a held post the viewer can see is still `forbidden` (vote,
     * comments). "author-edit": it passes to the handler, which allows the
     * author's own edit/delete (POST-AC-07).
     */
    allowHeld: "author-edit" | "none";
  };
  /** Status rule: vote (closed/shipped/merged) or comment (merged). */
  status?: "vote" | "comment";
  limit?: keyof typeof LIMITS;
  /** The ban copy of this action (OQ-29). */
  banned: (org: Org) => string;
};

const CLOSED_FOR_VOTES = new Set(["closed", "shipped", "merged"]);

const HELD_COPY = {
  vote: VOTING_OPENS_LATER,
  comment: COMMENTS_OPEN_LATER,
} as const;

/** Reads a string off the raw input; anything else is not found. */
function pick(from: Raw, raw: unknown): string {
  let value: unknown;
  try {
    value = from(raw);
  } catch {
    throw new NotFoundError();
  }
  if (typeof value !== "string") throw new NotFoundError();
  return value;
}

/**
 * Public board Server Actions (design §5.3). Checks run in this order and
 * stop at the first failure:
 * 1. auth (`requireUser`, then `user.created_at`)
 * 2. org by slug → not_found; membership and profile loaded (both optional)
 * 3. post in this org and visible: held → not_found unless author/member;
 *    for those, `allowHeld: "none"` → forbidden
 * 4. ban → forbidden with the action's copy
 * 5. status (vote: closed/shipped/merged; comment: merged) → forbidden
 * 6. rate limit (fail-open) → rate_limited
 * 7. zod → invalid; then the handler, whose domain call repeats 3–5 under
 *    the post's row lock.
 */
export function definePublicAction<S extends z.ZodType, T>(
  opts: PublicActionOpts<S>,
  handler: (
    ctx: PublicCtx,
    input: z.infer<S>,
  ) => Promise<{ data: T; tags: string[] }>,
): (headers: Headers, raw: unknown) => Promise<PublicActionResult<T>> {
  return async (headers, raw) => {
    const kept: string[] = [];
    const withKept = (tags: string[]) => [...new Set([...tags, ...kept])];
    try {
      // 1. auth
      const sessionUser = await requireUser(headers);
      const createdAt = await userCreatedAt(sessionUser.id);
      if (!createdAt) throw new UnauthorizedError();
      const user = { ...sessionUser, createdAt };

      // 2. org (+ optional membership and profile)
      const viewer = await loadBoardViewer(pick(opts.slugFrom, raw), user.id);
      if (!viewer) throw new NotFoundError();
      const { org, profile } = viewer;
      const member =
        viewer.member && hasRole(viewer.member.role, "member")
          ? viewer.member
          : null;

      // 3. post belongs to the org and is visible
      let post: Post | null = null;
      if (opts.post) {
        const { publicIdFrom, commentIdFrom } = opts.post;
        if (publicIdFrom)
          post = await findTargetPost(org, {
            publicId: pick(publicIdFrom, raw),
          });
        else if (commentIdFrom)
          post = await findTargetPost(org, {
            commentId: pick(commentIdFrom, raw),
          });
        if (!post) throw new NotFoundError();
        if (isHeld(post)) {
          const isAuthor = post.authorId !== null && post.authorId === user.id;
          if (!isAuthor && !member) throw new NotFoundError();
          if (opts.post.allowHeld === "none")
            throw new ForbiddenError(HELD_COPY[opts.status ?? "comment"]);
        }
      }

      // 4. ban
      if (profile?.bannedAt) throw new ForbiddenError(opts.banned(org));

      // 5. status
      if (post && opts.status === "vote" && CLOSED_FOR_VOTES.has(post.status))
        throw new ForbiddenError(VOTING_CLOSED, { status: post.status });
      if (post && opts.status === "comment" && post.status === "merged")
        throw new ForbiddenError(COMMENTS_CLOSED);

      // 6. rate limit
      if (opts.limit) await limitOrFailOpen(opts.limit, user.id);

      // 7. zod, then the handler
      const parsed = opts.schema.safeParse(raw);
      if (!parsed.success)
        throw new ValidationError(fieldErrorsOf(parsed.error));
      const { data, tags } = await handler(
        {
          user,
          org,
          member,
          profile,
          post,
          headers,
          keepTags: (t) => kept.push(...t),
        },
        parsed.data,
      );
      return { ok: true, data, tags: withKept(tags) };
    } catch (e) {
      if (e instanceof DomainError)
        return { ...toResult(e), tags: withKept([]) };
      throw e;
    }
  };
}
