import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/server/auth/auth";
import { loadPublicBoard } from "./_lib/public-board";

// Public and indexable: no robots override here.
export async function generateMetadata({
  params,
}: PageProps<"/[orgSlug]">): Promise<Metadata> {
  const { orgSlug } = await params;
  const { org } = await loadPublicBoard(orgSlug);
  return { title: `${org.name} · Launchpad` };
}

export default function PublicBoardPage({ params }: PageProps<"/[orgSlug]">) {
  return (
    <div className="flex flex-1 flex-col">
      {/* Params and the DB read are request data (Cache Components). */}
      <Suspense
        fallback={<p className="text-muted-foreground p-6 text-sm">Loading…</p>}
      >
        <PublicBoard params={params} />
      </Suspense>
    </div>
  );
}

/** ORG-AC-04: the org's default board; empty until posts exist (M1.2). */
async function PublicBoard({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { org, board } = await loadPublicBoard(orgSlug);

  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-240 items-center justify-between gap-4 px-6">
          <span className="flex items-center gap-2.5 font-semibold">
            <span
              aria-hidden="true"
              className="bg-inverse text-inverse-foreground flex size-7 items-center justify-center rounded-md text-sm"
            >
              {org.name.charAt(0).toUpperCase()}
            </span>
            {org.name}
          </span>
          {/* The session is request data; the board renders without it. */}
          <Suspense fallback={null}>
            <SignInLink orgSlug={org.slug} />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-240 flex-1 flex-col gap-6 px-6 py-8">
        <h1 className="text-[28px] leading-[34px] font-semibold tracking-[-0.02em]">
          {board.name}
        </h1>
        <div className="border-border rounded-xl border border-dashed p-10 text-center">
          <p className="font-semibold">No ideas yet</p>
          <p className="text-muted-foreground mt-1 text-sm">
            Be the first to tell {org.name} what to build.
          </p>
        </div>
      </main>
    </>
  );
}

/** Shown to signed-out visitors only; returns them to this board. */
async function SignInLink({ orgSlug }: { orgSlug: string }) {
  const session = await getSession(await headers());
  if (session) return null;
  return (
    <Link
      href={`/login?returnTo=/${orgSlug}`}
      className="text-link text-sm font-medium underline-offset-4 hover:underline"
    >
      Sign in
    </Link>
  );
}
