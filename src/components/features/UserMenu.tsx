"use client";

import { useTransition } from "react";
import { signOutAction } from "@/actions/auth";
import { Icon, Menu } from "@/components/primitives";

export function UserMenu({ email }: { email: string }) {
  const [signingOut, startSignOut] = useTransition();

  return (
    <Menu
      trigger={
        <span className="inline-flex items-center gap-1 px-2 py-1">
          {signingOut ? <Icon name="spinner" /> : null}
          {email}
          <Icon name="chevron-down" />
        </span>
      }
      items={[
        {
          label: "Sign out",
          icon: "log-out",
          onSelect: () => startSignOut(() => signOutAction()),
        },
      ]}
    />
  );
}
