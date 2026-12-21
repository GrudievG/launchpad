import { Skeleton as UiSkeleton } from "@/components/ui/skeleton";

/** Loading placeholder (muted pulse; reduced motion stops the pulse). */
export function Skeleton({
  width = "100%",
  height,
  shape = "line",
}: {
  /** Any CSS length, e.g. "60%" or "3rem". */
  width?: string;
  height: string;
  shape?: "line" | "block";
}) {
  return (
    <UiSkeleton
      aria-hidden="true"
      className={shape === "block" ? "rounded-lg" : "rounded-sm"}
      style={{ width, height }}
    />
  );
}
