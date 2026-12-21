// Tenant-scoped data access (ORG-AC-09, ADR-0009). Every query on a tenant
// table goes through tenant(orgId), which adds the organization filter itself.
// Later domains add their tables here.
import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db as defaultDb, type Db } from "./client";
import {
  boards,
  comments,
  endUserProfiles,
  member,
  moderationChecks,
  organization,
  postSubscriptions,
  posts,
  user,
  votes,
  type Board,
  type Comment,
  type EndUserProfile,
  type NewBoard,
  type NewComment,
  type ModerationCheck,
  type NewEndUserProfile,
  type NewModerationCheck,
  type NewPost,
  type Org,
  type Post,
} from "./schema";

export type OrgId = string & { readonly __brand: "OrgId" };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertOrgId(id: unknown): asserts id is OrgId {
  if (typeof id !== "string" || !UUID_RE.test(id))
    throw new Error("organizationId required");
}

/** Brands a validated organization id. Throws on empty or non-UUID input. */
export function asOrgId(id: string): OrgId {
  assertOrgId(id);
  return id;
}

/** True for a string Postgres accepts as uuid (guards forged ids). */
export const isUuid = (s: string): boolean => UUID_RE.test(s);

type PostKey = { id: string } | { publicId: string };
type PostPatch = Partial<Omit<NewPost, "id" | "organizationId">>;
type CommentPatch = Partial<
  Omit<NewComment, "id" | "organizationId" | "postId">
>;

export function tenant(orgId: OrgId) {
  assertOrgId(orgId);

  const postWhere = (key: PostKey) =>
    and(
      eq(posts.organizationId, orgId),
      "id" in key ? eq(posts.id, key.id) : eq(posts.publicId, key.publicId),
    );
  const commentWhere = (id: string) =>
    and(eq(comments.organizationId, orgId), eq(comments.id, id));

  return {
    /** The org row itself (the tenant root). */
    organization: {
      async get(db: Db = defaultDb): Promise<Org | null> {
        const [row] = await db
          .select()
          .from(organization)
          .where(eq(organization.id, orgId))
          .limit(1);
        return row ?? null;
      },
      /** Moderation settings (MOD-AC-08); other org fields stay with ORG. */
      async update(
        patch: Pick<Partial<Org>, "moderationMode" | "wordBlocklist">,
        db: Db = defaultDb,
      ): Promise<Org> {
        const [row] = await db
          .update(organization)
          .set(patch)
          .where(eq(organization.id, orgId))
          .returning();
        return row;
      },
    },

    members: {
      async has(userId: string, db: Db = defaultDb): Promise<boolean> {
        const [row] = await db
          .select({ id: member.id })
          .from(member)
          .where(
            and(eq(member.organizationId, orgId), eq(member.userId, userId)),
          )
          .limit(1);
        return row !== undefined;
      },
    },

    boards: {
      list(db: Db = defaultDb): Promise<Board[]> {
        return db
          .select()
          .from(boards)
          .where(eq(boards.organizationId, orgId))
          .orderBy(asc(boards.createdAt), asc(boards.id));
      },
      async findDefault(db: Db = defaultDb): Promise<Board | null> {
        const [row] = await db
          .select()
          .from(boards)
          .where(
            and(eq(boards.organizationId, orgId), eq(boards.isDefault, true)),
          )
          .limit(1);
        return row ?? null;
      },
      async insert(
        values: Omit<NewBoard, "organizationId">,
        db: Db = defaultDb,
      ): Promise<Board> {
        const [row] = await db
          .insert(boards)
          .values({ ...values, organizationId: orgId })
          .returning();
        return row;
      },
    },

    posts: {
      async byPublicId(
        publicId: string,
        db: Db = defaultDb,
      ): Promise<Post | null> {
        const [row] = await db
          .select()
          .from(posts)
          .where(postWhere({ publicId }))
          .limit(1);
        return row ?? null;
      },
      async byId(id: string, db: Db = defaultDb): Promise<Post | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .select()
          .from(posts)
          .where(postWhere({ id }))
          .limit(1);
        return row ?? null;
      },
      /** `select … for update`: serializes writes that depend on the row. */
      async lockForUpdate(
        key: PostKey,
        db: Db = defaultDb,
      ): Promise<Post | null> {
        if ("id" in key && !isUuid(key.id)) return null;
        const [row] = await db
          .select()
          .from(posts)
          .where(postWhere(key))
          .limit(1)
          .for("update");
        return row ?? null;
      },
      async byIdempotencyKey(
        authorId: string,
        key: string,
        db: Db = defaultDb,
      ): Promise<Post | null> {
        const [row] = await db
          .select()
          .from(posts)
          .where(
            and(
              eq(posts.organizationId, orgId),
              eq(posts.authorId, authorId),
              eq(posts.idempotencyKey, key),
            ),
          )
          .limit(1);
        return row ?? null;
      },
      /** Null when (author_id, idempotency_key) already exists. */
      async insert(
        values: Omit<NewPost, "organizationId">,
        db: Db = defaultDb,
      ): Promise<Post | null> {
        const [row] = await db
          .insert(posts)
          .values({ ...values, organizationId: orgId })
          .onConflictDoNothing({
            target: [posts.authorId, posts.idempotencyKey],
          })
          .returning();
        return row ?? null;
      },
      async update(
        id: string,
        patch: PostPatch,
        db: Db = defaultDb,
      ): Promise<Post> {
        const [row] = await db
          .update(posts)
          .set(patch)
          .where(postWhere({ id }))
          .returning();
        return row;
      },
      async delete(id: string, db: Db = defaultDb): Promise<void> {
        await db.delete(posts).where(postWhere({ id }));
      },
      /** Atomic `vote_count + delta`; never touches updated_at. */
      async addVotes(
        id: string,
        delta: number,
        db: Db = defaultDb,
      ): Promise<number> {
        const [row] = await db
          .update(posts)
          .set({ voteCount: sql`${posts.voteCount} + ${delta}` })
          .where(postWhere({ id }))
          .returning({ voteCount: posts.voteCount });
        return row.voteCount;
      },
      /** Atomic `comment_count + delta`; never touches updated_at. */
      async addComments(
        id: string,
        delta: number,
        db: Db = defaultDb,
      ): Promise<void> {
        await db
          .update(posts)
          .set({ commentCount: sql`${posts.commentCount} + ${delta}` })
          .where(postWhere({ id }));
      },
      /**
       * VOTE-AC-11: sets vote_count = count(votes) (incl. anonymized votes)
       * for every post of the org where they differ. Returns the rows fixed.
       */
      async recountVotes(db: Db = defaultDb): Promise<number> {
        return db.transaction(async (tx) => {
          // Lock the org's posts first (same lock as a vote), so votes in
          // flight commit before the count and new ones wait for it.
          // Without it, the update's snapshot misses an in-flight vote and
          // then overwrites that vote's increment with the stale count.
          await tx
            .select({ id: posts.id })
            .from(posts)
            .where(eq(posts.organizationId, orgId))
            .orderBy(asc(posts.id))
            .for("update");
          const fixed = await tx.execute<{ id: string }>(sql`
            update ${posts} p
            set vote_count = c.n
            from (
              select p2.id, count(v.id)::int as n
              from ${posts} p2
              left join ${votes} v
                on v.post_id = p2.id and v.organization_id = p2.organization_id
              where p2.organization_id = ${orgId}
              group by p2.id
            ) c
            where p.id = c.id
              and p.organization_id = ${orgId}
              and p.vote_count <> c.n
            returning p.id`);
          return fixed.rows.length;
        });
      },
    },

    votes: {
      /** `on conflict do nothing returning`: true only if a row was inserted. */
      async insert(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<boolean> {
        const rows = await db
          .insert(votes)
          .values({ organizationId: orgId, postId, userId })
          .onConflictDoNothing({ target: [votes.postId, votes.userId] })
          .returning({ id: votes.id });
        return rows.length === 1;
      },
      /** `delete … returning`: true only if a row was deleted. */
      async delete(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<boolean> {
        const rows = await db
          .delete(votes)
          .where(
            and(
              eq(votes.organizationId, orgId),
              eq(votes.postId, postId),
              eq(votes.userId, userId),
            ),
          )
          .returning({ id: votes.id });
        return rows.length > 0;
      },
      /** The ids among `postIds` that `userId` voted on (board viewer state). */
      async votedAmong(
        userId: string,
        postIds: string[],
        db: Db = defaultDb,
      ): Promise<string[]> {
        const ids = postIds.filter(isUuid);
        if (ids.length === 0) return [];
        const rows = await db
          .select({ postId: votes.postId })
          .from(votes)
          .where(
            and(
              eq(votes.organizationId, orgId),
              eq(votes.userId, userId),
              inArray(votes.postId, ids),
            ),
          );
        return rows.map((r) => r.postId);
      },
      /** Any vote not by `userId` (anonymized votes included). */
      async othersExist(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<boolean> {
        const [row] = await db
          .select({ id: votes.id })
          .from(votes)
          .where(
            and(
              eq(votes.organizationId, orgId),
              eq(votes.postId, postId),
              sql`${votes.userId} is distinct from ${userId}`,
            ),
          )
          .limit(1);
        return row !== undefined;
      },
    },

    subscriptions: {
      async add(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<void> {
        await db
          .insert(postSubscriptions)
          .values({ organizationId: orgId, postId, userId })
          .onConflictDoNothing();
      },
      async remove(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<void> {
        await db
          .delete(postSubscriptions)
          .where(
            and(
              eq(postSubscriptions.organizationId, orgId),
              eq(postSubscriptions.postId, postId),
              eq(postSubscriptions.userId, userId),
            ),
          );
      },
    },

    comments: {
      async byId(id: string, db: Db = defaultDb): Promise<Comment | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .select()
          .from(comments)
          .where(commentWhere(id))
          .limit(1);
        return row ?? null;
      },
      async lockForUpdate(
        id: string,
        db: Db = defaultDb,
      ): Promise<Comment | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .select()
          .from(comments)
          .where(commentWhere(id))
          .limit(1)
          .for("update");
        return row ?? null;
      },
      async byIdempotencyKey(
        authorId: string,
        key: string,
        db: Db = defaultDb,
      ): Promise<Comment | null> {
        const [row] = await db
          .select()
          .from(comments)
          .where(
            and(
              eq(comments.organizationId, orgId),
              eq(comments.authorId, authorId),
              eq(comments.idempotencyKey, key),
            ),
          )
          .limit(1);
        return row ?? null;
      },
      /** Null when (author_id, idempotency_key) already exists. */
      async insert(
        values: Omit<NewComment, "organizationId">,
        db: Db = defaultDb,
      ): Promise<Comment | null> {
        const [row] = await db
          .insert(comments)
          .values({ ...values, organizationId: orgId })
          .onConflictDoNothing({
            target: [comments.authorId, comments.idempotencyKey],
          })
          .returning();
        return row ?? null;
      },
      async update(
        id: string,
        patch: CommentPatch,
        db: Db = defaultDb,
      ): Promise<Comment> {
        const [row] = await db
          .update(comments)
          .set(patch)
          .where(commentWhere(id))
          .returning();
        return row;
      },
      /** A non-deleted official reply exists (POST-AC-08). */
      async hasOfficial(postId: string, db: Db = defaultDb): Promise<boolean> {
        const [row] = await db
          .select({ id: comments.id })
          .from(comments)
          .where(
            and(
              eq(comments.organizationId, orgId),
              eq(comments.postId, postId),
              eq(comments.isOfficial, true),
              isNull(comments.deletedAt),
            ),
          )
          .limit(1);
        return row !== undefined;
      },
      /**
       * POST-EC-19: any comment (deleted ones included) by someone other than
       * `userId`, or any official reply.
       */
      async othersExist(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<boolean> {
        const [row] = await db
          .select({ id: comments.id })
          .from(comments)
          .where(
            and(
              eq(comments.organizationId, orgId),
              eq(comments.postId, postId),
              or(
                sql`${comments.authorId} is distinct from ${userId}`,
                eq(comments.isOfficial, true),
              ),
            ),
          )
          .limit(1);
        return row !== undefined;
      },
      async idsByAuthor(
        postId: string,
        userId: string,
        db: Db = defaultDb,
      ): Promise<string[]> {
        const rows = await db
          .select({ id: comments.id })
          .from(comments)
          .where(
            and(
              eq(comments.organizationId, orgId),
              eq(comments.postId, postId),
              eq(comments.authorId, userId),
            ),
          );
        return rows.map((r) => r.id);
      },
    },

    profiles: {
      async byId(
        id: string,
        db: Db = defaultDb,
      ): Promise<EndUserProfile | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .select()
          .from(endUserProfiles)
          .where(
            and(
              eq(endUserProfiles.organizationId, orgId),
              eq(endUserProfiles.id, id),
            ),
          )
          .limit(1);
        return row ?? null;
      },
      async lockForUpdate(
        id: string,
        db: Db = defaultDb,
      ): Promise<EndUserProfile | null> {
        if (!isUuid(id)) return null;
        const [row] = await db
          .select()
          .from(endUserProfiles)
          .where(
            and(
              eq(endUserProfiles.organizationId, orgId),
              eq(endUserProfiles.id, id),
            ),
          )
          .limit(1)
          .for("update");
        return row ?? null;
      },
      async update(
        id: string,
        patch: Pick<Partial<EndUserProfile>, "nameModerationState">,
        db: Db = defaultDb,
      ): Promise<EndUserProfile> {
        const [row] = await db
          .update(endUserProfiles)
          .set(patch)
          .where(
            and(
              eq(endUserProfiles.organizationId, orgId),
              eq(endUserProfiles.id, id),
            ),
          )
          .returning();
        return row;
      },
      async byUser(
        userId: string,
        db: Db = defaultDb,
      ): Promise<EndUserProfile | null> {
        const [row] = await db
          .select()
          .from(endUserProfiles)
          .where(
            and(
              eq(endUserProfiles.organizationId, orgId),
              eq(endUserProfiles.userId, userId),
            ),
          )
          .limit(1);
        return row ?? null;
      },
      /**
       * Profiles whose name still awaits its re-check (MOD-AC-12), with the
       * owner's name and updatedAt (the re-check event's version inputs).
       */
      async pendingNames(
        db: Db = defaultDb,
      ): Promise<{ id: string; name: string; updatedAt: Date }[]> {
        return db
          .select({
            id: endUserProfiles.id,
            name: user.name,
            updatedAt: user.updatedAt,
          })
          .from(endUserProfiles)
          .innerJoin(user, eq(user.id, endUserProfiles.userId))
          .where(
            and(
              eq(endUserProfiles.organizationId, orgId),
              eq(endUserProfiles.nameModerationState, "pending"),
            ),
          )
          .orderBy(asc(endUserProfiles.id));
      },
      /** `on conflict do nothing`: null when the profile already exists. */
      async insertIfMissing(
        values: Omit<NewEndUserProfile, "organizationId">,
        db: Db = defaultDb,
      ): Promise<EndUserProfile | null> {
        const [row] = await db
          .insert(endUserProfiles)
          .values({ ...values, organizationId: orgId })
          .onConflictDoNothing({
            target: [endUserProfiles.organizationId, endUserProfiles.userId],
          })
          .returning();
        return row ?? null;
      },
    },

    moderationChecks: {
      /** Inserts check rows; organization_id is always this org (MOD-EC-11). */
      async insert(
        rows: Omit<NewModerationCheck, "id" | "organizationId" | "createdAt">[],
        db: Db = defaultDb,
      ): Promise<void> {
        if (rows.length === 0) return;
        await db
          .insert(moderationChecks)
          .values(rows.map((r) => ({ ...r, organizationId: orgId })));
      },
      async forTarget(
        targetType: "post" | "comment" | "profile",
        targetId: string,
        db: Db = defaultDb,
      ): Promise<ModerationCheck[]> {
        return db
          .select()
          .from(moderationChecks)
          .where(
            and(
              eq(moderationChecks.organizationId, orgId),
              eq(moderationChecks.targetType, targetType),
              eq(moderationChecks.targetId, targetId),
            ),
          )
          .orderBy(asc(moderationChecks.createdAt), asc(moderationChecks.id));
      },
      /**
       * MOD-EC-06: the latest `human` decision on the target is `hide` (an
       * unhide in M1.3 logs a later human `publish` row).
       */
      async hiddenByHuman(
        targetType: "post" | "comment" | "profile",
        targetId: string,
        db: Db = defaultDb,
      ): Promise<boolean> {
        const [row] = await db
          .select({ decision: moderationChecks.decision })
          .from(moderationChecks)
          .where(
            and(
              eq(moderationChecks.organizationId, orgId),
              eq(moderationChecks.targetType, targetType),
              eq(moderationChecks.targetId, targetId),
              eq(moderationChecks.provider, "human"),
            ),
          )
          .orderBy(desc(moderationChecks.createdAt), desc(moderationChecks.id))
          .limit(1);
        return row?.decision === "hide";
      },
      async deleteForTargets(
        targetType: "post" | "comment" | "profile",
        targetIds: string[],
        db: Db = defaultDb,
      ): Promise<void> {
        if (targetIds.length === 0) return;
        await db
          .delete(moderationChecks)
          .where(
            and(
              eq(moderationChecks.organizationId, orgId),
              eq(moderationChecks.targetType, targetType),
              inArray(moderationChecks.targetId, targetIds),
            ),
          );
      },
    },
  };
}

export type Tenant = ReturnType<typeof tenant>;
