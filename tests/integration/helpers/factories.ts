import { and, eq } from "drizzle-orm";
import { vi } from "vitest";
import { db } from "@/server/db/client";
import {
  boards,
  comments,
  endUserProfiles,
  member,
  organization,
  postSubscriptions,
  posts,
  votes,
  type Board,
  type NewComment,
  type NewPost,
  type Org,
  type Post,
  type User,
} from "@/server/db/schema";
import { asOrgId, type OrgId } from "@/server/db/tenant";
import type { ModerateFn } from "@/server/moderation/types";
import { newId } from "@/server/ids";
import { createUser } from "./db";

export type TestOrg = Org & { orgId: OrgId; board: Board };

/** Org with its default board (like createOrganization, without an owner). */
export async function makeOrg(
  opts: {
    slug?: string;
    moderationMode?: Org["moderationMode"];
    isDemo?: boolean;
  } = {},
): Promise<TestOrg> {
  const slug = opts.slug ?? `org-${newId().slice(-12)}`;
  const [org] = await db
    .insert(organization)
    .values({
      name: slug,
      slug,
      moderationMode: opts.moderationMode ?? "auto",
      isDemo: opts.isDemo ?? false,
    })
    .returning();
  const [board] = await db
    .insert(boards)
    .values({
      organizationId: org.id,
      name: "Feedback",
      slug: "feedback",
      isDefault: true,
    })
    .returning();
  return { ...org, orgId: asOrgId(org.id), board };
}

export function makeUser(
  opts: { name?: string; createdAt?: Date } = {},
): Promise<User> {
  return createUser({
    name: opts.name ?? "Test User",
    ...(opts.createdAt ? { createdAt: opts.createdAt } : {}),
  });
}

/**
 * Raw published post on the default board. With an author it mirrors
 * createPost: the author's vote (vote_count 1) and subscription.
 */
export async function makePost(
  org: TestOrg,
  author: User | null,
  overrides: Partial<NewPost> = {},
): Promise<Post> {
  const [post] = await db
    .insert(posts)
    .values({
      organizationId: org.id,
      boardId: org.board.id,
      authorId: author?.id ?? null,
      title: "An idea",
      body: "Details",
      moderationState: "published",
      voteCount: author ? 1 : 0,
      ...overrides,
    })
    .returning();
  if (author) {
    await db
      .insert(votes)
      .values({ organizationId: org.id, postId: post.id, userId: author.id });
    await db.insert(postSubscriptions).values({
      organizationId: org.id,
      postId: post.id,
      userId: author.id,
    });
  }
  return post;
}

/** Raw comment; does not touch comment_count. */
export async function makeComment(
  org: TestOrg,
  post: Post,
  author: User | null,
  overrides: Partial<NewComment> = {},
) {
  const [row] = await db
    .insert(comments)
    .values({
      organizationId: org.id,
      postId: post.id,
      authorId: author?.id ?? null,
      body: "A comment",
      moderationState: "published",
      ...overrides,
    })
    .returning();
  return row;
}

export async function addMember(
  org: TestOrg,
  user: User,
  role: "owner" | "admin" | "member" = "member",
): Promise<void> {
  await db
    .insert(member)
    .values({ organizationId: org.id, userId: user.id, role });
}

export async function ban(org: TestOrg, user: User): Promise<void> {
  await db
    .insert(endUserProfiles)
    .values({ organizationId: org.id, userId: user.id, bannedAt: new Date() })
    .onConflictDoUpdate({
      target: [endUserProfiles.organizationId, endUserProfiles.userId],
      set: { bannedAt: new Date() },
    });
}

/** Moderation stub: always `state`, no re-check. A vi.fn, so tests can spy. */
export function stubModerate(state: "published" | "pending" = "published") {
  return vi.fn<ModerateFn>(async () => ({ state, recheck: false }));
}

export async function reloadPost(id: string): Promise<Post> {
  const [row] = await db.select().from(posts).where(eq(posts.id, id));
  return row;
}

export async function subscribed(post: Post, user: User): Promise<boolean> {
  const rows = await db
    .select()
    .from(postSubscriptions)
    .where(
      and(
        eq(postSubscriptions.postId, post.id),
        eq(postSubscriptions.userId, user.id),
      ),
    );
  return rows.length === 1;
}

export async function votesOf(post: Post) {
  return db.select().from(votes).where(eq(votes.postId, post.id));
}
