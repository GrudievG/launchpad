import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { CommentForm } from "@/components/features/CommentForm";
import { CommentList } from "@/components/features/CommentList";
import { HeldBanner } from "@/components/features/HeldBanner";
import { PostAuthorActions } from "@/components/features/PostAuthorActions";
import { PublicHeader } from "@/components/features/PublicHeader";
import { ViewerProvider } from "@/components/features/ViewerContext";
import { VoteControl } from "@/components/features/VoteControl";
import { Markdown, Skeleton, StatusBadge } from "@/components/primitives";
import { formatDate, isoDate } from "@/lib/dates";
import type { PagePost } from "@/server/posts/public-page";
import { postMetadata } from "../../_lib/post-metadata";
import { loadPostPage } from "../../_lib/post-page";
import {
  getPostPageViewerState,
  type PostPageViewerState,
} from "../../_lib/viewer";

// POST-AC-10: title + description; held posts are noindex (POST-EC-04).
export async function generateMetadata({
  params,
}: PageProps<"/[orgSlug]/p/[publicId]">): Promise<Metadata> {
  const { orgSlug, publicId } = await params;
  const page = await loadPostPage(orgSlug, publicId);
  if (page.kind === "not_found") notFound();
  return postMetadata(page);
}

export default function PublicPostPage({
  params,
}: PageProps<"/[orgSlug]/p/[publicId]">) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<PostSkeleton />}>
        <PublicPost params={params} />
      </Suspense>
    </div>
  );
}

/**
 * The post page (UI spec "Post page", POST-AC-06). A published post comes
 * from the cache; a held one is read per request for its author and members
 * only (POST-EC-04/17). The viewer layer streams in through ViewerProvider
 * and never enters the cache (design D2).
 */
async function PublicPost({
  params,
}: {
  params: Promise<{ orgSlug: string; publicId: string }>;
}) {
  const { orgSlug, publicId } = await params;
  const page = await loadPostPage(orgSlug, publicId);
  if (page.kind === "not_found") notFound();
  const { org, data } = page;
  const held = page.kind === "held";
  const pv = getPostPageViewerState(org.id, data.id);

  const content = <PostContent post={data} held={held} />;

  return (
    <ViewerProvider value={pv.then((v) => v.viewer)}>
      <PublicHeader org={org} />
      <main className="mx-auto flex w-full max-w-190 flex-1 flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-6">
          <Link
            href={`/${org.slug}`}
            className="text-muted-foreground hover:text-foreground self-start text-sm"
          >
            ← All ideas
          </Link>
          {page.kind === "held" ? (
            <HeldBanner
              orgName={org.name}
              audience={page.viewer.isAuthor ? "author" : "member"}
              state={data.moderationState === "hidden" ? "hidden" : "pending"}
            />
          ) : null}
        </div>

        <article className="flex gap-4 sm:gap-6">
          <VoteControl
            slug={org.slug}
            post={{
              id: data.id,
              publicId: data.publicId,
              title: data.title,
              status: data.status,
              voteCount: data.voteCount,
            }}
            size="lg"
            held={held}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <Suspense fallback={content}>
              <AuthorActions slug={org.slug} post={data} viewer={pv}>
                {content}
              </AuthorActions>
            </Suspense>
          </div>
        </article>

        <section aria-labelledby="comments" className="flex flex-col gap-4">
          <h2 id="comments" className="text-lg font-semibold">
            Comments
            {held ? null : " "}
            {held ? null : (
              <span className="text-muted-foreground font-normal">
                {data.commentCount}
              </span>
            )}
          </h2>
          {held ? (
            // COMMENT-EC-05: nobody comments on a held post.
            <p className="text-muted-foreground rounded-xl border border-dashed p-6 text-center text-[15px]">
              Comments open once the post is approved.
            </p>
          ) : (
            <>
              <CommentList
                slug={org.slug}
                comments={data.comments}
                viewer={pv}
              />
              <div className="border-t pt-6">
                <CommentForm slug={org.slug} publicId={data.publicId} />
              </div>
            </>
          )}
        </section>
      </main>
    </ViewerProvider>
  );
}

/** Title, meta (status · author · date) and the Markdown body. */
function PostContent({ post, held }: { post: PagePost; held: boolean }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.02em] break-words">
          {post.title}
        </h1>
        <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge
            status={
              !held
                ? post.status
                : post.moderationState === "hidden"
                  ? "hidden"
                  : "awaiting"
            }
          />
          <span>{post.authorName}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={isoDate(post.createdAt)}>
            {formatDate(post.createdAt)}
          </time>
        </div>
      </div>
      {post.body ? <Markdown source={post.body} /> : null}
    </>
  );
}

/** Edit / Delete for the author while allowed (POST-AC-07/08/09). */
async function AuthorActions({
  slug,
  post,
  viewer,
  children,
}: {
  slug: string;
  post: PagePost;
  viewer: Promise<PostPageViewerState>;
  children: ReactNode;
}) {
  const { page } = await viewer;
  if (!page?.isAuthor || (!page.canEdit && !page.canDelete)) return children;
  return (
    <PostAuthorActions
      slug={slug}
      publicId={post.publicId}
      title={post.title}
      body={post.body}
      canEdit={page.canEdit}
      canDelete={page.canDelete}
    >
      {children}
    </PostAuthorActions>
  );
}

/** Loading: title, meta and body lines, no spinner. */
function PostSkeleton() {
  return (
    <>
      <div className="h-14 border-b" />
      <main
        aria-busy="true"
        aria-label="Loading idea"
        className="mx-auto flex w-full max-w-190 flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10"
      >
        <Skeleton width="6rem" height="0.875rem" />
        <div className="flex gap-4 sm:gap-6">
          <Skeleton shape="block" width="3.5rem" height="4rem" />
          <div className="flex flex-1 flex-col gap-3 pt-1">
            <Skeleton width="60%" height="1.5rem" />
            <Skeleton width="30%" height="0.875rem" />
            <Skeleton width="90%" height="0.875rem" />
            <Skeleton width="80%" height="0.875rem" />
          </div>
        </div>
      </main>
    </>
  );
}
