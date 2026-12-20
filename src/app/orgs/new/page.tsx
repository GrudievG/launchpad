import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, Logo } from "@/components/primitives";
import { CreateOrgForm } from "@/components/features/CreateOrgForm";
import { getSession } from "@/server/auth/auth";

export const metadata: Metadata = {
  title: "Create your organization · Launchpad",
  robots: { index: false },
};

export default function NewOrgPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="flex w-full max-w-sm flex-col items-center gap-6">
        <Logo variant="full" size={32} />
        <div className="w-full">
          <Card title="Create your organization">
            {/* The session is request data (Cache Components). */}
            <Suspense
              fallback={
                <p className="text-muted-foreground text-sm">Loading…</p>
              }
            >
              <SignedInForm />
            </Suspense>
          </Card>
        </div>
      </div>
    </main>
  );
}

async function SignedInForm() {
  if (!(await getSession(await headers())))
    redirect("/login?returnTo=/orgs/new");
  return <CreateOrgForm />;
}
