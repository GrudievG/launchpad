"use client";

import type { ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon, type IconName } from "./Icon";

export type MenuItem = {
  /** React key; defaults to `label` (set it when labels can repeat). */
  id?: string;
  label: string;
  onSelect: () => void;
  icon?: IconName;
};

export function Menu({
  trigger,
  items,
}: {
  trigger: ReactNode;
  items: MenuItem[];
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-md text-sm outline-none focus-visible:ring-3">
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.id ?? item.label}
            onSelect={item.onSelect}
          >
            {item.icon ? <Icon name={item.icon} /> : null}
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
