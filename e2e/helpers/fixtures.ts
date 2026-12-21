// Arranges e2e state through the app's own domain functions and tenant
// helpers (no raw cross-tenant SQL), against the same database as the app
// server. The env is set before the first load, so src/lib/env.ts parses
// the e2e values (E2E_ENV), never a .env file.
//
// src/ is loaded through tsx's scoped require: Playwright's transform does
// not map the "@/..." paths of modules that src/ itself require()s.
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { register } from "tsx/cjs/api";
import { E2E_ENV } from "./env";

Object.assign(process.env, E2E_ENV);

type PostStatus =
  "open" | "under_review" | "planned" | "in_progress" | "shipped" | "closed";

const tsx = register({ namespace: "e2e-fixtures" });
const from = resolve(process.cwd(), "e2e/helpers/fixtures.ts");
const load = <T>(id: string): T => tsx.require(id, from) as T;

function loadDeps() {
  return {
    ...load<typeof import("../../src/server/db/client")>(
      "../../src/server/db/client",
    ),
    schema: load<typeof import("../../src/server/db/schema")>(
      "../../src/server/db/schema",
    ),
    ...load<typeof import("../../src/server/db/tenant")>(
      "../../src/server/db/tenant",
    ),
    ...load<typeof import("../../src/server/org/create")>(
      "../../src/server/org/create",
    ),
    ...load<typeof import("../../src/server/posts/create")>(
      "../../src/server/posts/create",
    ),
    ...load<typeof import("../../src/server/comments/create")>(
      "../../src/server/comments/create",
    ),
    ...load<typeof import("drizzle-orm")>("drizzle-orm"),
  };
}

let loaded: ReturnType<typeof loadDeps> | null = null;

async function deps() {
  loaded ??= loadDeps();
  return loaded;
}

/** A unique suffix for emails and slugs (tests run on one shared DB). */
export const uniq = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A verified user with a name (an existing account, not a sign-up). */
export async function createUser(email: string, name: string): Promise<string> {
  const { db, schema, eq } = await deps();
  await db
    .insert(schema.user)
    .values({ email, name, emailVerified: true })
    .onConflictDoNothing({ target: schema.user.email });
  const [row] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);
  return row.id;
}

async function orgBySlug(slug: string) {
  const { db, schema, eq, asOrgId } = await deps();
  const [org] = await db
    .select({ id: schema.organization.id, name: schema.organization.name })
    .from(schema.organization)
    .where(eq(schema.organization.slug, slug))
    .limit(1);
  if (!org) throw new Error(`fixtures: no org ${slug}`);
  return { orgId: asOrgId(org.id), name: org.name };
}

export type BoardFixture = {
  slug: string;
  orgName: string;
  posts: { publicId: string; title: string }[];
};

/**
 * A fresh org (own owner, so the per-user org limit never bites) whose
 * owner posted `posts` through createPost (published by the fake
 * classifier); the owner also adds each post's `comments` (createComment;
 * `official` = an official reply). `status` is set last, through the tenant
 * helper.
 */
export async function createBoard(
  posts: {
    title: string;
    body?: string;
    status?: PostStatus;
    comments?: { body: string; official?: boolean }[];
  }[],
): Promise<BoardFixture> {
  const { createOrganization, createPost, createComment, tenant, asOrgId } =
    await deps();
  const n = uniq();
  const ownerEmail = `owner-${n}@example.com`;
  const ownerId = await createUser(ownerEmail, `Owner ${n}`);
  const slug = `e2e-${n}`;
  const orgName = `Board ${n}`;
  const { org } = await createOrganization(ownerId, { name: orgName, slug });
  const orgId = asOrgId(org.id);

  const created: BoardFixture["posts"] = [];
  const owner = { id: ownerId, name: `Owner ${n}`, createdAt: new Date(0) };
  for (const p of posts) {
    const { post } = await createPost(orgId, owner, {
      title: p.title,
      body: p.body ?? "",
      idempotencyKey: randomUUID(),
    });
    if (post.moderationState !== "published")
      throw new Error(`fixtures: "${p.title}" was not published`);
    for (const c of p.comments ?? [])
      await createComment(
        orgId,
        owner,
        post.publicId,
        {
          body: c.body,
          idempotencyKey: randomUUID(),
          official: c.official ?? false,
        },
        { isMember: true },
      );
    if (p.status && p.status !== "open")
      await tenant(orgId).posts.update(post.id, {
        status: p.status,
        statusChangedAt: new Date(),
      });
    created.push({ publicId: post.publicId, title: post.title });
  }
  return { slug, orgName, posts: created };
}

/** Changes a post's status behind the app's back (no cache invalidation). */
export async function setPostStatus(
  slug: string,
  publicId: string,
  status: PostStatus,
): Promise<void> {
  const { tenant } = await deps();
  const { orgId } = await orgBySlug(slug);
  const t = tenant(orgId);
  const post = await t.posts.byPublicId(publicId);
  if (!post) throw new Error(`fixtures: no post ${publicId}`);
  await t.posts.update(post.id, { status, statusChangedAt: new Date() });
}

/** Bans `email` on the board (its end-user profile, created if missing). */
export async function banUser(slug: string, email: string): Promise<void> {
  const { db, schema, eq, tenant } = await deps();
  const { orgId } = await orgBySlug(slug);
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);
  const inserted = await tenant(orgId).profiles.insertIfMissing({
    userId: u.id,
    bannedAt: new Date(),
  });
  if (!inserted) throw new Error(`fixtures: ${email} already has a profile`);
}

/** How many posts and votes `email` has on the board. */
export async function activityOf(
  slug: string,
  email: string,
): Promise<{ posts: number; votes: number }> {
  const { db, schema, eq, and, count } = await deps();
  const { orgId } = await orgBySlug(slug);
  const [u] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email))
    .limit(1);
  if (!u) return { posts: 0, votes: 0 };
  const [p] = await db
    .select({ n: count() })
    .from(schema.posts)
    .where(
      and(
        eq(schema.posts.organizationId, orgId),
        eq(schema.posts.authorId, u.id),
      ),
    );
  const [v] = await db
    .select({ n: count() })
    .from(schema.votes)
    .where(
      and(
        eq(schema.votes.organizationId, orgId),
        eq(schema.votes.userId, u.id),
      ),
    );
  return { posts: p.n, votes: v.n };
}
