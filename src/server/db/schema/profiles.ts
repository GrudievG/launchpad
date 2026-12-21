import { boolean, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads this file without tsconfig paths.
import { newId } from "../../ids";
import { organization, user } from "./auth";
import { moderationState } from "./posts";

const tstz = (name: string) => timestamp(name, { withTimezone: true });

// A person as a customer of one org, created lazily on first action.
// company_id / company_link_source arrive with M1.3 (design §4).
export const endUserProfiles = pgTable(
  "end_user_profiles",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    bannedAt: tstz("banned_at"),
    emailNotifications: boolean("email_notifications").default(true).notNull(),
    nameModerationState: moderationState("name_moderation_state")
      .default("published")
      .notNull(),
    createdAt: tstz("created_at").defaultNow().notNull(),
  },
  (table) => [
    unique("end_user_profiles_organization_id_user_id_unique").on(
      table.organizationId,
      table.userId,
    ),
    // Target for composite FKs (profile_id, organization_id) from later tables.
    unique("end_user_profiles_id_organization_id_unique").on(
      table.id,
      table.organizationId,
    ),
  ],
);

export type EndUserProfile = typeof endUserProfiles.$inferSelect;
export type NewEndUserProfile = typeof endUserProfiles.$inferInsert;
