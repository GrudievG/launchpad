import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/primitives";
import { getSession } from "@/server/auth/auth";
import { resolveAdminLanding } from "@/server/org/queries";

export const metadata: Metadata = {
  title: "Admin · Launchpad",
  robots: { index: false },
};

export default function AdminLandingPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-8">
      {/* The session is request data (Cache Components). */}
      <Suspense
        fallback={<p className="text-muted-foreground text-sm">Loading…</p>}
      >
        <Landing />
      </Suspense>
    </main>
  );
}

/**
 * Active org if the user is still a member, else first org by name
 * (ORG-EC-09), else the empty state.
 */
async function Landing() {
  const session = await getSession(await headers());
  if (!session) redirect("/login?returnTo=/admin");

  const slug = await resolveAdminLanding(
    session.user.id,
    session.session.activeOrganizationId ?? null,
  );
  if (slug) redirect(`/admin/${slug}`);

  return (
    <div className="w-full max-w-sm">
      <Card title="Create your organization">
        <div className="flex flex-col gap-3 text-sm">
          <p className="text-muted-foreground">
            You are not a member of any organization yet.
          </p>
          <Link
            href="/orgs/new"
            className="text-primary font-medium underline-offset-4 hover:underline"
          >
            Create your organization
          </Link>
        </div>
      </Card>
    </div>
  );
}
