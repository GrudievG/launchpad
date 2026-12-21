import type { Metadata } from "next";
import { Suspense } from "react";
import { BoardControls } from "@/components/features/BoardControls";
import { Composer } from "@/components/features/Composer";
import { LoadMore } from "@/components/features/LoadMore";
import { PostRow } from "@/components/features/PostRow";
import { PublicHeader } from "@/components/features/PublicHeader";
import { ViewerProvider } from "@/components/features/ViewerContext";
import { ButtonLink, Skeleton, statusLabel } from "@/components/primitives";
import {
  DEFAULT_BOARD_QUERY,
  boardQueryFrom,
  boardSearch,
  type BoardQuery,
} from "@/lib/board-query";
import { getBoardPageCached, type OrgPublic } from "./_lib/cached";
import { loadPublicBoard } from "./_lib/public-board";
import { getViewerState } from "./_lib/viewer";

const subtitle = (orgName: string) =>
  `Tell ${orgName} what to build next. Vote on ideas you need.`;

// Public and indexable (POST-AC-10): title and description, no robots override.
export async function generateMetadata({
  params,
}: PageProps<"/[orgSlug]">): Promise<Metadata> {
  const { orgSlug } = await params;
  const org = await loadPublicBoard(orgSlug);
  return { title: `${org.name} · Launchpad`, description: subtitle(org.name) };
}

export default function PublicBoardPage({
  params,
  searchParams,
}: PageProps<"/[orgSlug]">) {
  return (
    <div className="flex flex-1 flex-col">
      {/* Params are request data (Cache Components); the reads are cached. */}
      <Suspense fallback={<BoardSkeleton />}>
        <PublicBoard params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * The board (UI spec "Board"): cached org, title and list; the viewer
 * layer (header actions, vote state, composer) streams in through
 * ViewerProvider and never enters the cache (design D2).
 */
async function PublicBoard({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orgSlug } = await params;
  const org = await loadPublicBoard(orgSlug);
  const query = boardQueryFrom(await searchParams);
  const page = await getBoardPageCached(org.id, query.sort, query.status, null);
  const viewer = getViewerState(
    org.id,
    page.rows.map((r) => r.id),
  );

  return (
    <ViewerProvider value={viewer}>
      <PublicHeader org={org} />
      <main className="mx-auto flex w-full max-w-240 flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em]">
            {org.boardName}
          </h1>
          <p className="text-muted-foreground text-[15px] leading-6">
            {subtitle(org.name)}
          </p>
        </div>
        <Composer slug={org.slug} orgName={org.name} />
        <div className="flex flex-col gap-4">
          <BoardControls slug={org.slug} query={query} />
          {page.rows.length === 0 ? (
            <EmptyBoard org={org} query={query} />
          ) : (
            <div className="flex flex-col">
              <ul className="flex flex-col">
                {page.rows.map((row) => (
                  <PostRow key={row.id} slug={org.slug} row={row} />
                ))}
              </ul>
              <LoadMore
                key={`${query.sort}:${query.status}`}
                slug={org.slug}
                query={query}
                initialCursor={page.nextCursor}
                total={page.total}
                firstPageIds={page.rows.map((r) => r.id)}
              />
            </div>
          )}
        </div>
      </main>
    </ViewerProvider>
  );
}

/** Empty board, or nothing with the chosen status (UI spec "Board states"). */
function EmptyBoard({ org, query }: { org: OrgPublic; query: BoardQuery }) {
  const status =
    query.status === "default" || query.status === "all" ? null : query.status;
  return (
    <div className="border-border flex flex-col items-center gap-1 rounded-xl border p-10 text-center">
      {status ? (
        <>
          <p className="font-semibold">No posts with this status</p>
          <p className="text-muted-foreground text-[15px]">
            Nothing is {statusLabel(status)} yet.
          </p>
          <div className="mt-3">
            <ButtonLink
              variant="outline"
              href={`/${org.slug}${boardSearch({ ...DEFAULT_BOARD_QUERY, sort: query.sort })}`}
              scroll={false}
            >
              Show all except Closed
            </ButtonLink>
          </div>
        </>
      ) : (
        <>
          <p className="font-semibold">No ideas yet</p>
          <p className="text-muted-foreground text-[15px]">
            Be the first to tell {org.name} what to build.
          </p>
        </>
      )}
    </div>
  );
}

/** Loading: 3 skeleton rows, no spinner (UI spec "Board states"). */
function BoardSkeleton() {
  return (
    <>
      <div className="h-14 border-b" />
      <main className="mx-auto flex w-full max-w-240 flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <Skeleton width="10rem" height="2.125rem" />
        <ul
          aria-busy="true"
          aria-label="Loading ideas"
          className="flex flex-col"
        >
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex gap-4 border-t py-4">
              <Skeleton shape="block" width="3rem" height="3.5rem" />
              <div className="flex flex-1 flex-col gap-2 pt-1">
                <Skeleton width="50%" height="0.875rem" />
                <Skeleton width="80%" height="0.875rem" />
                <Skeleton width="25%" height="0.875rem" />
              </div>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
