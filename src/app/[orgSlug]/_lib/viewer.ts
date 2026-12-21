import { headers } from "next/headers";
import type { Role } from "@/server/auth/roles";
import { getSession } from "@/server/auth/auth";
import { loadBoardViewerState } from "@/server/board/viewer";
import { asOrgId } from "@/server/db/tenant";
import {
  loadPostPageViewer,
  type PostPageViewer,
} from "@/server/posts/page-viewer";

/**
 * Per-viewer layer of the public pages (design D2). Uncached: it reads the
 * session, so it never enters a "use cache" scope; client components get it
 * through ViewerProvider as a promise.
 */
export type ViewerState = {
  signedIn: boolean;
  userId?: string;
  /** The stored name, for the avatar (empty until the user picks one). */
  name?: string;
  /** Signed in with an empty `user.name`: forms ask for one (POST-AC-12). */
  needsName: boolean;
  role: Role | null;
  banned: boolean;
  votedPostIds: Set<string>;
  /** Filled on the post page (comments); empty on the board. */
  ownCommentIds: Set<string>;
};

export const SIGNED_OUT: ViewerState = {
  signedIn: false,
  needsName: false,
  role: null,
  banned: false,
  votedPostIds: new Set(),
  ownCommentIds: new Set(),
};

/** The viewer for a request's headers (the Load more route passes its own). */
export async function viewerStateFor(
  h: Headers,
  orgId: string,
  postIds: string[],
): Promise<ViewerState> {
  const session = await getSession(h);
  if (!session) return SIGNED_OUT;
  const { user } = session;
  const v = await loadBoardViewerState(asOrgId(orgId), user.id, postIds);
  return {
    signedIn: true,
    userId: user.id,
    name: user.name,
    needsName: user.name.trim() === "",
    role: v.role,
    banned: v.banned,
    votedPostIds: new Set(v.votedPostIds),
    ownCommentIds: new Set(),
  };
}

/** The current request's viewer (pages). */
export async function getViewerState(
  orgId: string,
  postIds: string[],
): Promise<ViewerState> {
  return viewerStateFor(await headers(), orgId, postIds);
}

/** The post page's viewer: the shared ViewerState plus post-only facts. */
export type PostPageViewerState = {
  viewer: ViewerState;
  /** Author actions and held comments; null when signed out. */
  page: PostPageViewer | null;
};

/** The current request's viewer on the post page of `postId`. */
export async function getPostPageViewerState(
  orgId: string,
  postId: string,
): Promise<PostPageViewerState> {
  const session = await getSession(await headers());
  if (!session) return { viewer: SIGNED_OUT, page: null };
  const { user } = session;
  const page = await loadPostPageViewer(asOrgId(orgId), user.id, postId);
  return {
    viewer: {
      signedIn: true,
      userId: user.id,
      name: user.name,
      needsName: user.name.trim() === "",
      role: page.role,
      banned: page.banned,
      votedPostIds: new Set(page.voted ? [postId] : []),
      ownCommentIds: new Set(page.ownCommentIds),
    },
    page,
  };
}
