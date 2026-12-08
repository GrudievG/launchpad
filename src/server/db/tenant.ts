// Tenant-scoped data access (ORG-AC-09, ADR-0009). Every query on a tenant
// table goes through tenant(orgId), which adds the organization filter itself.
// Later domains add their tables here.
import { and, asc, eq } from "drizzle-orm";
import { db as defaultDb, type Db } from "./client";
import { boards, type Board, type NewBoard } from "./schema";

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

export function tenant(orgId: OrgId) {
  assertOrgId(orgId);

  return {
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
  };
}

export type Tenant = ReturnType<typeof tenant>;
