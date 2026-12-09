import { eq } from "drizzle-orm";
import { rateLimit } from "@/server/adapters/rate-limit";
import { isDemoUser } from "@/server/auth/guards";
import { db } from "@/server/db/client";
import { member, organization, type Board, type Org } from "@/server/db/schema";
import { asOrgId, tenant } from "@/server/db/tenant";
import {
  ConflictError,
  ForbiddenError,
  RateLimitedError,
  ValidationError,
} from "@/server/errors";
import { newId } from "@/server/ids";
import { validateSlug } from "./slug";

/** ORG-EC-11: 5 org creations per user per day; no cap on total orgs. */
const CREATE_LIMIT = { limit: 5, windowSec: 24 * 60 * 60 };
const SLUG_UNIQUE = "organization_slug_unique";

/** Postgres unique violation on organization.slug (Drizzle wraps pg errors). */
function isSlugTaken(error: unknown): boolean {
  let e = error;
  // A few levels of `.cause` at most; guards against cyclic causes.
  for (let depth = 0; depth < 5 && e && typeof e === "object"; depth++) {
    const pg = e as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (pg.code === "23505" && pg.constraint === SLUG_UNIQUE) return true;
    e = pg.cause;
  }
  return false;
}

/** `organization` is the tenant root, so this lookup has no tenant filter. */
async function slugExists(slug: string): Promise<boolean> {
  const [row] = await db
    .select({ id: organization.id })
    .from(organization)
    .where(eq(organization.slug, slug))
    .limit(1);
  return row !== undefined;
}

async function underDailyLimit(userId: string): Promise<boolean> {
  try {
    const { allowed } = await rateLimit(
      `org-create:user:${userId}`,
      CREATE_LIMIT,
    );
    return allowed;
  } catch {
    // Fail closed: a limiter outage refuses creation.
    return false;
  }
}

/**
 * Creates an org with the user as owner and the default "Feedback" board in
 * one transaction (ORG-AC-01). `name` must already be trimmed and 1–80 chars
 * (createOrgInput). Order: demo check → slug rules → slug taken → rate limit
 * (only valid, free slugs use quota) → transaction. The unique constraint
 * still settles races (23505 → Slug taken). The slug is validated, never
 * rewritten.
 */
export async function createOrganization(
  userId: string,
  input: { name: string; slug: string },
): Promise<{ org: Org; board: Board }> {
  if (await isDemoUser(userId))
    throw new ForbiddenError("Disabled in the shared demo");

  const slug = validateSlug(input.slug);
  if (!slug.ok) throw new ValidationError({ slug: slug.message });

  if (await slugExists(input.slug))
    throw new ConflictError("slug", "Slug taken");

  if (!(await underDailyLimit(userId)))
    throw new RateLimitedError("Too many organizations created today.");

  try {
    return await db.transaction(async (tx) => {
      // moderation_mode, word_blocklist and is_demo keep their DB defaults
      // (auto, [], false — ORG-AC-03).
      const [org] = await tx
        .insert(organization)
        .values({ id: newId(), name: input.name, slug: input.slug })
        .returning();
      await tx
        .insert(member)
        .values({ organizationId: org.id, userId, role: "owner" });
      const board = await tenant(asOrgId(org.id)).boards.insert(
        { name: "Feedback", slug: "feedback", isDefault: true },
        tx,
      );
      return { org, board };
    });
  } catch (error) {
    if (isSlugTaken(error)) throw new ConflictError("slug", "Slug taken");
    throw error;
  }
}
