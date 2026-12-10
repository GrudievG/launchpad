import { Suspense } from "react";
import { getAdminContext } from "./_lib/admin-context";

export default function OrgOverviewPage({
  params,
}: PageProps<"/admin/[orgSlug]">) {
  return (
    <Suspense fallback={null}>
      <Overview params={params} />
    </Suspense>
  );
}

async function Overview({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  // The page checks membership itself; it does not rely on the layout.
  const { org } = await getAdminContext(orgSlug);
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
      <p className="text-muted-foreground text-sm">
        Your admin overview will appear here.
      </p>
    </section>
  );
}
