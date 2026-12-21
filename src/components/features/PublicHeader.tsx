"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useTransition } from "react";
import { signOutAction } from "@/actions/auth";
import { Avatar, ButtonLink, Icon, Menu } from "@/components/primitives";
import { signInHref } from "@/lib/return-to";
import { useViewer } from "./ViewerContext";

/**
 * Public header (board + post page, UI spec "Public header"): org tile and
 * name left; right: "Sign in" (signed out) or the avatar menu, plus "Admin"
 * for workspace members. The right side waits for the viewer.
 */
export function PublicHeader({ org }: { org: { name: string; slug: string } }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 w-full max-w-240 items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href={`/${org.slug}`}
          className="flex min-w-0 items-center gap-2.5 font-semibold"
        >
          <span
            aria-hidden="true"
            className="bg-inverse text-inverse-foreground flex size-7 shrink-0 items-center justify-center rounded-md text-sm"
          >
            {org.name.charAt(0).toUpperCase()}
          </span>
          <span className="truncate">{org.name}</span>
        </Link>
        <Suspense fallback={null}>
          <ViewerActions slug={org.slug} />
        </Suspense>
      </div>
    </header>
  );
}

function ViewerActions({ slug }: { slug: string }) {
  const viewer = useViewer();
  const [signingOut, startSignOut] = useTransition();
  // Sign-in comes back to this page and query (AUTH-AC-06), as VoteControl.
  const pathname = usePathname();
  const search = useSearchParams().toString();

  if (!viewer.signedIn)
    return (
      <Link
        href={signInHref(pathname, search)}
        className="text-link inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline"
      >
        Sign in
      </Link>
    );

  return (
    <div className="flex items-center gap-3">
      {viewer.role ? (
        <ButtonLink variant="outline" size="sm" href={`/admin/${slug}`}>
          Admin
        </ButtonLink>
      ) : null}
      <Menu
        trigger={
          <span className="inline-flex items-center gap-1">
            {signingOut ? <Icon name="spinner" /> : null}
            <Avatar name={viewer.name?.trim() ?? ""} />
            {viewer.name?.trim() ? null : (
              <span className="sr-only">Your account</span>
            )}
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
    </div>
  );
}
