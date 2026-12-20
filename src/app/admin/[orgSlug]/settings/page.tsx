import { Suspense } from "react";
import { Card } from "@/components/primitives";
import { OrgNameForm } from "@/components/features/OrgNameForm";
import { hasRole } from "@/server/auth/roles";
import { getAdminContext } from "../_lib/admin-context";

export default function OrgSettingsPage({
  params,
}: PageProps<"/admin/[orgSlug]/settings">) {
  return (
    <div className="w-full max-w-160">
      <Card title="Organization settings">
        <Suspense
          fallback={<p className="text-muted-foreground text-sm">Loading…</p>}
        >
          <Settings params={params} />
        </Suspense>
      </Card>
    </div>
  );
}

/**
 * ORG-AC-10: Admin/Owner can edit the name; members see it read-only.
 * No slug or logo input anywhere (ORG-AC-07).
 */
async function Settings({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { org, member } = await getAdminContext(orgSlug);

  if (!hasRole(member.role, "admin"))
    return (
      <dl className="flex flex-col gap-1 text-sm">
        <dt className="text-muted-foreground">Organization name</dt>
        <dd>{org.name}</dd>
      </dl>
    );

  // Keyed by name so a rename elsewhere resets the form's local state.
  return (
    <OrgNameForm key={org.name} orgSlug={org.slug} initialName={org.name} />
  );
}
