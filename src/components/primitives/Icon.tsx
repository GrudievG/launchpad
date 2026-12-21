import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock,
  EyeOff,
  Info,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  Plus,
  User,
  X,
  type LucideIcon,
} from "lucide-react";

export type IconName =
  | "spinner"
  | "github"
  | "google"
  | "mail"
  | "chevron-down"
  | "log-out"
  | "check"
  | "plus"
  | "chevron-up"
  | "lock"
  | "clock"
  | "eye-off"
  | "alert-circle"
  | "info"
  | "message"
  | "user"
  | "x";

// lucide-react ships no brand logos, so GitHub and Google are inline SVGs.
function GithubMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a10.9 10.9 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z" />
    </svg>
  );
}

function GoogleMark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M21.35 11.1H12v2.98h5.35c-.5 2.4-2.52 3.62-5.35 3.62a6 6 0 1 1 0-12c1.5 0 2.86.55 3.9 1.45l2.16-2.16A9 9 0 1 0 12 21c5.2 0 8.65-3.65 8.65-8.8 0-.38-.04-.75-.3-1.1Z" />
    </svg>
  );
}

const lucideIcons: Partial<Record<IconName, LucideIcon>> = {
  spinner: Loader2,
  mail: Mail,
  "chevron-down": ChevronDown,
  "log-out": LogOut,
  check: Check,
  plus: Plus,
  "chevron-up": ChevronUp,
  lock: Lock,
  clock: Clock,
  "eye-off": EyeOff,
  "alert-circle": CircleAlert,
  info: Info,
  message: MessageSquare,
  user: User,
  x: X,
};

export function Icon({
  name,
  size = 16,
}: {
  name: IconName;
  className?: never;
  /** DESIGN.md §7: 16 default, 14 in meta, 12 in badges. */
  size?: 12 | 14 | 16 | 20;
}) {
  if (name === "github") return <GithubMark size={size} />;
  if (name === "google") return <GoogleMark size={size} />;
  const Lucide = lucideIcons[name]!;
  return (
    <Lucide
      size={size}
      aria-hidden="true"
      className={name === "spinner" ? "animate-spin" : undefined}
    />
  );
}
