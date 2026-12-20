import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { OrgSwitcher } from "@/components/features/OrgSwitcher";
import { Logo } from "@/components/primitives";
import { UserMenu } from "@/components/features/UserMenu";
import { isDemoUser } from "@/server/auth/guards";
import { listMyOrgs } from "@/server/org/queries";
import { getAdminContext } from "./_lib/admin-context";

export const metadata: Metadata = {
  title: "Admin · Launchpad",
  robots: { index: false },
};

export default function AdminOrgLayout({
  children,
  params,
}: LayoutProps<"/admin/[orgSlug]">) {
  return (
    <div className="flex flex-1 flex-col">
      {/* Params and session are request data (Cache Components). The pages
          render inside the shell, so only after the membership check. */}
      <Suspense
        fallback={<p className="text-muted-foreground p-6 text-sm">Loading…</p>}
      >
        <AdminShell params={params}>{children}</AdminShell>
      </Suspense>
    </div>
  );
}

async function AdminShell({
  params,
  children,
}: {
  params: Promise<{ orgSlug: string }>;
  children: ReactNode;
}) {
  const { orgSlug } = await params;
  const { user, org } = await getAdminContext(orgSlug);
  const [orgs, demo] = await Promise.all([
    listMyOrgs(user.id),
    isDemoUser(user.id),
  ]);

  return (
    <>
      <header className="flex h-14 items-center justify-between gap-4 border-b px-6">
        <div className="flex items-center gap-4">
          <Link href="/admin" aria-label="Launchpad home" className="shrink-0">
            <Logo size={28} />
          </Link>
          <OrgSwitcher
            orgs={orgs.map(({ name, slug }) => ({ name, slug }))}
            currentSlug={org.slug}
            canCreate={!demo}
          />
          <nav className="flex items-center gap-3 text-sm">
            <Link
              href={`/admin/${org.slug}`}
              className="text-muted-foreground hover:text-foreground"
            >
              Overview
            </Link>
            <Link
              href={`/admin/${org.slug}/settings`}
              className="text-muted-foreground hover:text-foreground"
            >
              Settings
            </Link>
          </nav>
        </div>
        <UserMenu email={user.email} />
      </header>
      <main className="flex-1 p-6">{children}</main>
    </>
  );
}
