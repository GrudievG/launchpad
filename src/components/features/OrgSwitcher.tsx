"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { switchOrgAction } from "@/actions/org";
import { Icon, Menu, toast, type MenuItem } from "@/components/primitives";

export type SwitcherOrg = { name: string; slug: string };

/**
 * ORG-AC-05: lists exactly the user's orgs (from listMyOrgs, never the auth
 * plugin). Choosing one sets the active org on the server and opens
 * /admin/<slug>. The create entry is hidden in the demo (ORG-AC-12).
 */
export function OrgSwitcher({
  orgs,
  currentSlug,
  canCreate,
}: {
  orgs: SwitcherOrg[];
  currentSlug: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  const current = orgs.find((o) => o.slug === currentSlug);

  function choose(orgSlug: string) {
    startSwitch(async () => {
      // A successful call redirects and never returns here.
      const result = await switchOrgAction({ orgSlug });
      if (!result.ok) toast.error("Could not open that organization.");
    });
  }

  const items: MenuItem[] = orgs.map((org) => ({
    id: org.slug,
    label: org.name,
    icon: org.slug === currentSlug ? "check" : undefined,
    onSelect: () => choose(org.slug),
  }));
  if (canCreate)
    items.push({
      id: "create-organization",
      label: "Create organization",
      icon: "plus",
      onSelect: () => router.push("/orgs/new"),
    });

  return (
    <Menu
      trigger={
        <span className="inline-flex items-center gap-1 px-2 py-1 font-medium">
          {switching ? <Icon name="spinner" /> : null}
          {current?.name ?? currentSlug}
          <Icon name="chevron-down" />
        </span>
      }
      items={items}
    />
  );
}
