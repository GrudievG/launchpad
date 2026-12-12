import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/primitives";
import { CreateOrgForm } from "@/components/features/CreateOrgForm";
import { getSession } from "@/server/auth/auth";

export const metadata: Metadata = {
  title: "Create your organization · Launchpad",
  robots: { index: false },
};

export default function NewOrgPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      <div className="w-full max-w-sm">
        <Card title="Create your organization">
          {/* The session is request data (Cache Components). */}
          <Suspense
            fallback={<p className="text-muted-foreground text-sm">Loading…</p>}
          >
            <SignedInForm />
          </Suspense>
        </Card>
      </div>
    </main>
  );
}

async function SignedInForm() {
  if (!(await getSession(await headers())))
    redirect("/login?returnTo=/orgs/new");
  return <CreateOrgForm />;
}
