import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, Logo } from "@/components/primitives";
import { LoginForm } from "@/components/features/LoginForm";
import { safeReturnTo } from "@/lib/return-to";
import { getSession } from "@/server/auth/auth";
import { authErrorMessage } from "@/server/auth/error-messages";

export const metadata: Metadata = {
  title: "Sign in · Launchpad",
  robots: { index: false },
};

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        <Logo variant="full" size={32} />
        <div className="w-full">
          <Card title="Sign in to Launchpad">
            {/* Session and searchParams are request data (Cache Components). */}
            <Suspense
              fallback={
                <p className="text-muted-foreground text-sm">Loading…</p>
              }
            >
              <Login searchParams={searchParams} />
            </Suspense>
          </Card>
        </div>
      </div>
    </main>
  );
}

async function Login({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const callbackURL = safeReturnTo(first(params.returnTo));
  // AUTH-AC-06: an already signed-in visitor goes straight back.
  if (await getSession(await headers())) redirect(callbackURL);

  return (
    <LoginForm
      callbackURL={callbackURL}
      initialEmail={first(params.email) ?? ""}
      errorMessage={authErrorMessage(first(params.error))}
      messages={{
        rateLimited: authErrorMessage("RATE_LIMITED")!,
        failed: authErrorMessage("unknown")!,
      }}
    />
  );
}
