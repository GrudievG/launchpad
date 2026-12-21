"use client";

import {
  Avatar as UiAvatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";
import { Icon } from "./Icon";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts.at(-1)![0]!).toUpperCase();
}

/** Round avatar with initials fallback; `inverse` marks official replies. */
export function Avatar({
  name,
  src,
  size = "md",
  tone = "default",
}: {
  name: string;
  src?: string | null;
  size?: "sm" | "md" | "lg";
  tone?: "default" | "inverse";
}) {
  return (
    <UiAvatar size={size === "md" ? "default" : size}>
      {src ? <AvatarImage src={src} alt="" /> : null}
      <AvatarFallback
        className={
          tone === "inverse"
            ? "bg-inverse text-inverse-foreground text-xs font-semibold"
            : "bg-muted text-foreground text-xs font-semibold"
        }
      >
        {name.trim() === "" ? (
          // No name yet (POST-AC-12): a generic person, never made-up letters.
          <span
            aria-hidden="true"
            data-avatar-fallback="icon"
            className="inline-flex"
          >
            <Icon name="user" size={16} />
          </span>
        ) : (
          <>
            <span aria-hidden="true">{initials(name)}</span>
            <span className="sr-only">{name}</span>
          </>
        )}
      </AvatarFallback>
    </UiAvatar>
  );
}
