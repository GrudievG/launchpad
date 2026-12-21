import { headers } from "next/headers";
import { permanentRedirect } from "next/navigation";
import { cache } from "react";
import { getSession } from "@/server/auth/auth";
import { tenant, asOrgId } from "@/server/db/tenant";
import {
  getPublicPostPage,
  toPagePost,
  type PagePost,
} from "@/server/posts/public-page";
import { getPostForViewer } from "@/server/posts/read";
import {
  getOrgPublicCached,
  getPublishedPostCached,
  type OrgPublic,
} from "./cached";

export type HeldViewer = {
  userId: string;
  isAuthor: boolean;
  isMember: boolean;
};

export type PostPage =
  | { kind: "published"; org: OrgPublic; data: PagePost }
  | { kind: "held"; org: OrgPublic; data: PagePost; viewer: HeldViewer }
  | { kind: "not_found" };

const redirectToTarget = (slug: string, targetPublicId: string): never =>
  // POST-EC-12: 308 to the target (MERGE-AC-02).
  permanentRedirect(`/${slug}/p/${targetPublicId}`);

/**
 * The post page `/{orgSlug}/p/{publicId}` (design §5.6). The cached
 * published read comes first; on a miss the session decides: a held post is
 * shown, uncached, only to its author and to workspace members (POST-EC-04,
 * POST-EC-17); anyone else gets not_found, as for another org's or an
 * unknown id (POST-EC-10). Deduped per request (metadata + page).
 */
export const loadPostPage = cache(
  async (orgSlug: string, publicId: string): Promise<PostPage> => {
    const org = await getOrgPublicCached(orgSlug);
    if (!org) return { kind: "not_found" };

    const orgId = asOrgId(org.id);
    // A cached miss can be stale (a held post published since, by the
    // re-check job): re-read the public data uncached before the held path,
    // so a published post is never shown as held or hidden from visitors.
    const published =
      (await getPublishedPostCached(org.id, publicId)) ??
      (await getPublicPostPage(orgId, publicId));
    if (published?.kind === "merged")
      redirectToTarget(org.slug, published.targetPublicId);
    if (published?.kind === "post")
      return { kind: "published", org, data: published.post };

    const session = await getSession(await headers());
    if (!session) return { kind: "not_found" };
    const userId = session.user.id;
    const isMember = await tenant(orgId).members.has(userId);
    const view = await getPostForViewer(orgId, publicId, { userId, isMember });
    if (!view) return { kind: "not_found" };
    // Held posts have no comments yet (COMMENT-EC-05).
    return {
      kind: "held",
      org,
      data: toPagePost(view, []),
      viewer: {
        userId,
        isAuthor: view.post.authorId === userId,
        isMember,
      },
    };
  },
);
