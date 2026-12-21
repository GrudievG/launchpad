import { and, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { endUserProfiles, posts, user, type Post } from "@/server/db/schema";
import type { OrgId } from "@/server/db/tenant";
import { displayName } from "@/server/profiles/display-name";
import { isHeld } from "./access";

export type PostView = { post: Post; authorName: string };
/** Who is looking; null = signed out. `isMember` = member of this org. */
export type Viewer = { userId: string; isMember: boolean };

async function loadPost(
  orgId: OrgId,
  publicId: string,
): Promise<PostView | null> {
  const [row] = await db
    .select({
      post: posts,
      author: { name: user.name },
      nameState: endUserProfiles.nameModerationState,
    })
    .from(posts)
    .leftJoin(user, eq(user.id, posts.authorId))
    .leftJoin(
      endUserProfiles,
      and(
        eq(endUserProfiles.organizationId, posts.organizationId),
        eq(endUserProfiles.userId, posts.authorId),
      ),
    )
    .where(and(eq(posts.organizationId, orgId), eq(posts.publicId, publicId)))
    .limit(1);
  if (!row) return null;
  return {
    post: row.post,
    authorName: displayName(
      row.author,
      row.nameState ? { nameModerationState: row.nameState } : null,
    ),
  };
}

/** The public read: published posts only (MOD-EC-09); null otherwise. */
export async function getPublishedPost(
  orgId: OrgId,
  publicId: string,
): Promise<PostView | null> {
  const view = await loadPost(orgId, publicId);
  return view && !isHeld(view.post) ? view : null;
}

/**
 * The uncached read for held posts (POST-EC-04, POST-EC-17): a pending or
 * hidden post is returned only to its author and to workspace members.
 */
export async function getPostForViewer(
  orgId: OrgId,
  publicId: string,
  viewer: Viewer | null,
): Promise<PostView | null> {
  const view = await loadPost(orgId, publicId);
  if (!view) return null;
  if (!isHeld(view.post)) return view;
  if (!viewer) return null;
  const isAuthor = view.post.authorId === viewer.userId;
  return isAuthor || viewer.isMember ? view : null;
}
