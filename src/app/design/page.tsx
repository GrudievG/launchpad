import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { env } from "@/lib/env";
import { Showcase } from "./Showcase";

// Internal primitives showcase (DESIGN.md): previews and local only.
export const metadata: Metadata = {
  title: "Design · Launchpad",
  robots: { index: false, follow: false },
};

export default function DesignPage() {
  if (env.VERCEL_ENV === "production") notFound();
  return <Showcase />;
}
