import Image from "next/image";

/**
 * Launchpad brand (DESIGN.md §9). Never recoloured with an org accent.
 * `mark` = the square mark only; `full` = mark + wordmark.
 */
export function Logo({
  variant = "mark",
  size = 24,
}: {
  variant?: "mark" | "full";
  size?: number;
}) {
  if (variant === "mark")
    return (
      <Image
        src="/brand/launchpad-mark.svg"
        alt="Launchpad"
        width={size}
        height={size}
        unoptimized
      />
    );
  return (
    <Image
      src="/brand/launchpad-logo.svg"
      alt="Launchpad"
      width={Math.round(size * LOGO_RATIO)}
      height={size}
      unoptimized
    />
  );
}

const LOGO_RATIO = 173.8 / 36; // viewBox of launchpad-logo.svg
