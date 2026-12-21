import { Suspense } from "react";
import { Card } from "@/components/primitives";
import { ModerationSettingsCard } from "@/components/features/ModerationSettingsCard";
import { OrgNameForm } from "@/components/features/OrgNameForm";
import { hasRole } from "@/server/auth/roles";
import { moderationSettingsView } from "@/server/moderation/settings";
import { getAdminContext } from "../_lib/admin-context";

export default function OrgSettingsPage({
  params,
}: PageProps<"/admin/[orgSlug]/settings">) {
  return (
    <div className="flex w-full max-w-160 flex-col gap-6">
      <Suspense
        fallback={
          <Card title="Organization settings">
            <p className="text-muted-foreground text-sm">Loading…</p>
          </Card>
        }
      >
        <Settings params={params} />
      </Suspense>
    </div>
  );
}

/**
 * ORG-AC-10: Admin/Owner can edit the name; members see it read-only.
 * No slug or logo input anywhere (ORG-AC-07).
 * MOD-AC-08: the Moderation card is editable for Admin/Owner only.
 */
async function Settings({ params }: { params: Promise<{ orgSlug: string }> }) {
  const { orgSlug } = await params;
  const { org, member } = await getAdminContext(orgSlug);
  const moderation = moderationSettingsView(org, member.role);

  return (
    <>
      <Card title="Organization settings">
        {hasRole(member.role, "admin") ? (
          // Keyed by name so a rename elsewhere resets the form's local state.
          <OrgNameForm
            key={org.name}
            orgSlug={org.slug}
            initialName={org.name}
          />
        ) : (
          <dl className="flex flex-col gap-1 text-sm">
            <dt className="text-muted-foreground">Organization name</dt>
            <dd>{org.name}</dd>
          </dl>
        )}
      </Card>
      <Card title="Moderation">
        <ModerationSettingsCard
          // Keyed by the saved values so a change from elsewhere resets state.
          key={`${moderation.mode}:${moderation.blocklist.join("\n")}`}
          orgSlug={org.slug}
          {...moderation}
        />
      </Card>
    </>
  );
}
