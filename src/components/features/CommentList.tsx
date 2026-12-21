import { Suspense, type ReactNode } from "react";
import type { PostPageViewerState } from "@/app/[orgSlug]/_lib/viewer";
import { Avatar, Markdown, StatusBadge } from "@/components/primitives";
import { toPageComment, type PageComment } from "@/server/posts/public-page";
import { CommentActions } from "./CommentActions";
import { CommentDate, avatarName } from "./comment-meta";
import { OfficialReply } from "./OfficialReply";

/**
 * The comments of a published post (UI spec "Post page", COMMENT-AC-01/03):
 * official replies first as cards, then the rest oldest → newest. The
 * cached list shows first; the viewer layer then adds their held comments
 * (COMMENT-EC-01) and the Edit / Delete buttons.
 */
export function CommentList({
  slug,
  comments,
  viewer,
}: {
  slug: string;
  comments: PageComment[];
  viewer: Promise<PostPageViewerState>;
}) {
  return (
    <Suspense fallback={<Comments slug={slug} comments={comments} />}>
      <ViewerComments slug={slug} comments={comments} viewer={viewer} />
    </Suspense>
  );
}

async function ViewerComments({
  slug,
  comments,
  viewer: promise,
}: {
  slug: string;
  comments: PageComment[];
  viewer: Promise<PostPageViewerState>;
}) {
  const { viewer, page } = await promise;
  const held = (page?.heldComments ?? []).map(toPageComment);
  const isMember = viewer.role !== null;
  const canChange = (c: PageComment) =>
    !c.deleted &&
    !viewer.banned &&
    (c.isOfficial ? isMember : viewer.ownCommentIds.has(c.id));
  return (
    <Comments
      slug={slug}
      comments={mergeComments(comments, held)}
      canChange={canChange}
    />
  );
}

/** Official first (oldest first), then oldest → newest (COMMENT-AC-01/03). */
export function mergeComments(
  published: PageComment[],
  held: PageComment[],
): PageComment[] {
  const time = (c: PageComment) => new Date(c.createdAt).getTime();
  return [...published, ...held].sort(
    (a, b) =>
      Number(b.isOfficial) - Number(a.isOfficial) ||
      time(a) - time(b) ||
      a.id.localeCompare(b.id),
  );
}

function Comments({
  slug,
  comments,
  canChange = () => false,
}: {
  slug: string;
  comments: PageComment[];
  canChange?: (c: PageComment) => boolean;
}) {
  if (comments.length === 0)
    return <p className="text-muted-foreground text-[15px]">No comments yet</p>;

  const body = (c: PageComment): ReactNode => {
    const rendered = <Markdown source={c.body} />;
    return canChange(c) ? (
      <CommentActions slug={slug} commentId={c.id} body={c.body}>
        {rendered}
      </CommentActions>
    ) : (
      rendered
    );
  };

  const official = comments.filter((c) => c.isOfficial && !c.deleted);
  const rest = comments.filter((c) => !official.includes(c));
  return (
    <div className="flex flex-col gap-3">
      {official.map((c) => (
        <OfficialReply key={c.id} comment={c}>
          {body(c)}
        </OfficialReply>
      ))}
      {rest.length > 0 ? (
        <ul className="flex flex-col">
          {rest.map((c) => (
            <li key={c.id} className="flex gap-3 border-t py-4">
              <Avatar name={c.deleted ? "" : avatarName(c.authorName)} />
              {c.deleted ? (
                <p className="text-muted-foreground self-center text-[15px] italic">
                  [deleted] · <CommentDate date={c.createdAt} />
                </p>
              ) : (
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold">{c.authorName}</span>
                    {c.moderationState === "pending" ? (
                      <StatusBadge status="awaiting" />
                    ) : c.moderationState === "hidden" ? (
                      <StatusBadge status="hidden" />
                    ) : null}
                    <span className="text-muted-foreground">
                      <CommentDate date={c.createdAt} />
                    </span>
                  </div>
                  {body(c)}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
