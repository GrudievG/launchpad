import { Check, CircleAlert, Info } from "lucide-react";
import { toast as sonnerToast } from "sonner";
import { Toaster as UiToaster } from "@/components/ui/sonner";

// DESIGN.md §6–7: bottom-right, 4 s (a reading time, not a motion duration;
// hover pauses it), title + one line, the icon carries the tone. The slide-up
// 8px + fade (dur-base) lives in globals.css.
const TOAST_LIFETIME_MS = 4000;

export function Toaster() {
  return (
    <UiToaster
      position="bottom-right"
      duration={TOAST_LIFETIME_MS}
      icons={{
        success: <Check className="size-4" />,
        info: <Info className="size-4" />,
        warning: <CircleAlert className="size-4" />,
        error: <CircleAlert className="size-4" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "cn-toast !items-start !gap-3 !rounded-xl !border-border !bg-card !text-foreground !shadow-md",
          title: "!text-sm !font-semibold",
          description: "!text-sm !text-muted-foreground",
          success: "[&_[data-icon]]:text-primary",
          info: "[&_[data-icon]]:text-muted-foreground",
          warning: "[&_[data-icon]]:text-warning",
          error: "[&_[data-icon]]:text-destructive",
        },
      }}
    />
  );
}

type Tone = "success" | "info" | "warning" | "error";

function show(tone: Tone, title: string, description?: string): void {
  sonnerToast[tone](title, description ? { description } : undefined);
}

export const toast = {
  success: (title: string, description?: string) =>
    show("success", title, description),
  info: (title: string, description?: string) =>
    show("info", title, description),
  warning: (title: string, description?: string) =>
    show("warning", title, description),
  error: (title: string, description?: string) =>
    show("error", title, description),
};
