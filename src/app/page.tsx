import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/server/auth/auth";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Launchpad</h1>
      <p className="text-muted-foreground">
        Public feedback board, roadmap and changelog.
      </p>
      {/* The session is request data (Cache Components). */}
      <Suspense fallback={<span className="h-5" aria-hidden="true" />}>
        <EntryLink />
      </Suspense>
    </main>
  );
}

async function EntryLink() {
  const signedIn = (await getSession(await headers())) !== null;
  return (
    <Link
      href={signedIn ? "/admin" : "/login"}
      className="text-primary font-medium underline-offset-4 hover:underline"
    >
      {signedIn ? "Go to admin" : "Sign in"}
    </Link>
  );
}
