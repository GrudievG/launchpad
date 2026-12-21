import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads this file without tsconfig paths.
import { newId, newPublicId } from "../../ids";
import { organization, user } from "./auth";
import { boards } from "./boards";

const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const postStatus = pgEnum("post_status", [
  "open",
  "under_review",
  "planned",
  "in_progress",
  "shipped",
  "closed",
  "merged",
]);

export const moderationState = pgEnum("moderation_state", [
  "published",
  "pending",
  "hidden",
]);

// `updated_at` has no $onUpdate on purpose: it is the content version the
// moderation re-check compares (design §5.1), so only content edits may bump
// it — counter updates (vote_count, comment_count) must not.
export const posts = pgTable(
  "posts",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    publicId: text("public_id")
      .notNull()
      .unique()
      .$defaultFn(() => newPublicId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull(),
    authorId: uuid("author_id").references(() => user.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    body: text("body").default("").notNull(),
    status: postStatus("status").default("open").notNull(),
    moderationState: moderationState("moderation_state").notNull(),
    mergedIntoId: uuid("merged_into_id"),
    voteCount: integer("vote_count").default(0).notNull(),
    commentCount: integer("comment_count").default(0).notNull(),
    idempotencyKey: text("idempotency_key"),
    lastNotifiedStatus: postStatus("last_notified_status"),
    statusChangedAt: tstz("status_changed_at"),
    createdAt: tstz("created_at").defaultNow().notNull(),
    updatedAt: tstz("updated_at").defaultNow().notNull(),
  },
  (table) => [
    // Target for composite FKs (post_id, organization_id) from child tables.
    unique("posts_id_organization_id_unique").on(
      table.id,
      table.organizationId,
    ),
    unique("posts_author_id_idempotency_key_unique").on(
      table.authorId,
      table.idempotencyKey,
    ),
    foreignKey({
      name: "posts_board_id_organization_id_fk",
      columns: [table.boardId, table.organizationId],
      foreignColumns: [boards.id, boards.organizationId],
    }).onDelete("cascade"),
    // No ON DELETE in data-model.md → NO ACTION.
    foreignKey({
      name: "posts_merged_into_id_organization_id_fk",
      columns: [table.mergedIntoId, table.organizationId],
      foreignColumns: [table.id, table.organizationId],
    }),
    check(
      "posts_status_merged_check",
      sql`(${table.status} = 'merged') = (${table.mergedIntoId} is not null)`,
    ),
    check("posts_vote_count_check", sql`${table.voteCount} >= 0`),
    check("posts_comment_count_check", sql`${table.commentCount} >= 0`),
    check("posts_title_check", sql`char_length(${table.title}) <= 120`),
    check("posts_body_check", sql`char_length(${table.body}) <= 5000`),
    // DESC NULLS FIRST is Postgres' default for DESC, so these indexes serve
    // a plain `order by … desc` (drizzle `desc()`); drizzle-kit would
    // otherwise emit NULLS LAST, which that ORDER BY can't use.
    // Board "Top" sort with keyset pagination.
    index("posts_board_top_idx").on(
      table.organizationId,
      table.boardId,
      table.moderationState,
      table.voteCount.desc().nullsFirst(),
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    // Board "New" sort with keyset pagination.
    index("posts_board_new_idx").on(
      table.organizationId,
      table.boardId,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index("posts_organization_id_status_idx").on(
      table.organizationId,
      table.status,
    ),
  ],
);

export const votes = pgTable(
  "votes",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    // NULL = anonymized (user deleted); NULLs are distinct in the unique key.
    userId: uuid("user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: tstz("created_at").defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "votes_post_id_organization_id_fk",
      columns: [table.postId, table.organizationId],
      foreignColumns: [posts.id, posts.organizationId],
    }).onDelete("cascade"),
    unique("votes_post_id_user_id_unique").on(table.postId, table.userId),
    index("votes_organization_id_user_id_idx").on(
      table.organizationId,
      table.userId,
    ),
  ],
);

// `updated_at` has no $onUpdate, for the same reason as posts.
export const comments = pgTable(
  "comments",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    authorId: uuid("author_id").references(() => user.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    isOfficial: boolean("is_official").default(false).notNull(),
    moderationState: moderationState("moderation_state").notNull(),
    deletedAt: tstz("deleted_at"),
    idempotencyKey: text("idempotency_key"),
    createdAt: tstz("created_at").defaultNow().notNull(),
    updatedAt: tstz("updated_at").defaultNow().notNull(),
  },
  (table) => [
    foreignKey({
      name: "comments_post_id_organization_id_fk",
      columns: [table.postId, table.organizationId],
      foreignColumns: [posts.id, posts.organizationId],
    }).onDelete("cascade"),
    unique("comments_author_id_idempotency_key_unique").on(
      table.authorId,
      table.idempotencyKey,
    ),
    index("comments_post_id_created_at_id_idx").on(
      table.postId,
      table.createdAt,
      table.id,
    ),
    check("comments_body_check", sql`char_length(${table.body}) <= 2000`),
  ],
);

export const postSubscriptions = pgTable(
  "post_subscriptions",
  {
    postId: uuid("post_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: tstz("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({
      name: "post_subscriptions_post_id_user_id_pk",
      columns: [table.postId, table.userId],
    }),
    foreignKey({
      name: "post_subscriptions_post_id_organization_id_fk",
      columns: [table.postId, table.organizationId],
      foreignColumns: [posts.id, posts.organizationId],
    }).onDelete("cascade"),
  ],
);

export type Post = typeof posts.$inferSelect;
export type NewPost = typeof posts.$inferInsert;
export type Vote = typeof votes.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type NewComment = typeof comments.$inferInsert;
export type PostSubscription = typeof postSubscriptions.$inferSelect;
