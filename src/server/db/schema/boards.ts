import {
  boolean,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
// Relative imports: drizzle-kit loads this file without tsconfig paths.
import { newId } from "../../ids";
import { organization } from "./auth";

export const boards = pgTable(
  "boards",
  {
    id: uuid("id")
      .primaryKey()
      .$defaultFn(() => newId()),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    isDefault: boolean("is_default").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    unique("boards_organization_id_slug_unique").on(
      table.organizationId,
      table.slug,
    ),
    // Target for composite FKs (board_id, organization_id) from child tables.
    unique("boards_id_organization_id_unique").on(
      table.id,
      table.organizationId,
    ),
  ],
);

export type Board = typeof boards.$inferSelect;
export type NewBoard = typeof boards.$inferInsert;
