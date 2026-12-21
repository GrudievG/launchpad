"use client";

import type { ReactElement } from "react";
import {
  Tooltip as UiTooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Inverse tooltip (DESIGN.md §3). The trigger must be a single focusable
 * element; it shows on hover and on keyboard focus. Screen readers should not
 * depend on it: link the same text with aria-describedby (see VoteButton).
 */
export function Tooltip({
  content,
  children,
  side = "top",
  open,
}: {
  content: string;
  children: ReactElement;
  side?: "top" | "right" | "bottom" | "left";
  /** Forces the tooltip open (showcase only). */
  open?: boolean;
}) {
  return (
    <TooltipProvider>
      <UiTooltip open={open}>
        <TooltipTrigger asChild>{children}</TooltipTrigger>
        <TooltipContent
          side={side}
          sideOffset={6}
          className="bg-inverse text-inverse-foreground [&_svg]:bg-inverse [&_svg]:fill-inverse"
        >
          {content}
        </TooltipContent>
      </UiTooltip>
    </TooltipProvider>
  );
}
