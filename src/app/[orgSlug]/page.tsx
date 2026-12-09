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
      <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
        <span className="font-semibold">{org.name}</span>
        {/* The session is request data; the board renders without it. */}
        <Suspense fallback={null}>
          <SignInLink orgSlug={org.slug} />
        </Suspense>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 p-6">
        <h1 className="text-2xl font-semibold tracking-tight">{board.name}</h1>
        <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          No ideas yet — be the first
        </p>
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
      className="text-primary text-sm font-medium underline-offset-4 hover:underline"
    >
      Sign in
    </Link>
  );
}
