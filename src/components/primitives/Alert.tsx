import type { ReactNode } from "react";
import {
  Alert as UiAlert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Icon, type IconName } from "./Icon";

export type AlertTone = "warning" | "error" | "info";

const tones: Record<AlertTone, { className: string; icon: IconName }> = {
  // Awaiting approval, rate limits.
  warning: {
    className: "bg-warning-soft border-warning-border text-warning",
    icon: "alert-circle",
  },
  error: {
    className: "bg-destructive-soft border-destructive/30 text-destructive",
    icon: "alert-circle",
  },
  info: {
    className: "bg-brand-soft border-brand-soft text-brand-soft-foreground",
    icon: "info",
  },
};

/** Icon + text; errors are announced (role=alert), the rest politely. */
export function Alert({
  tone,
  title,
  children,
}: {
  tone: AlertTone;
  title?: string;
  children: ReactNode;
}) {
  const t = tones[tone];
  return (
    <UiAlert
      role={tone === "error" ? "alert" : "status"}
      data-tone={tone}
      className={`gap-x-2.5 rounded-lg px-4 py-3 text-sm ${t.className}`}
    >
      <Icon name={t.icon} />
      {title ? (
        <AlertTitle className="font-semibold">{title}</AlertTitle>
      ) : null}
      <AlertDescription className="text-current">{children}</AlertDescription>
    </UiAlert>
  );
}
