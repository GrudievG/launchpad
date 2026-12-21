import {
  boolean,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads this file without tsconfig paths.
import { newId } from "../../ids";
import { organization, user } from "./auth";

export const moderationTarget = pgEnum("moderation_target", [
  "post",
  "comment",
  "profile",
]);

export const moderationDecision = pgEnum("moderation_decision", [
  "publish",
  "hold",
  "error",
  "hide",
]);

// Log table with a polymorphic target (no FK on target_id). For target
// `profile`, target_id = end_user_profiles.id.
export const moderationChecks = pgTable(
  "moderation_checks",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    targetType: moderationTarget("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    // 'rules' | 'openai' | 'human'
    provider: text("provider").notNull(),
    // The moderator, for `human` rows.
    actorId: uuid("actor_id").references(() => user.id, {
      onDelete: "set null",
    }),
    flagged: boolean("flagged").default(false).notNull(),
    categories: jsonb("categories"),
    scores: jsonb("scores"),
    decision: moderationDecision("decision").notNull(),
    error: text("error"),
    // Version of the content the check judged (MOD-EC-05).
    contentVersion: text("content_version"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("moderation_checks_target_idx").on(
      table.organizationId,
      table.targetType,
      table.targetId,
      table.createdAt,
    ),
  ],
);

export type ModerationCheck = typeof moderationChecks.$inferSelect;
export type NewModerationCheck = typeof moderationChecks.$inferInsert;
