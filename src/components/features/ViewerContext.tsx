"use client";

import { createContext, use, type ReactNode } from "react";
import type { ViewerState } from "@/app/[orgSlug]/_lib/viewer";

export type { ViewerState };

const ViewerContext = createContext<Promise<ViewerState> | null>(null);

/**
 * Hands the per-viewer layer (design D2) to client components as a promise,
 * so the cached markup streams first. Readers suspend until it resolves:
 * wrap each reader in <Suspense> with a viewer-neutral fallback.
 */
export function ViewerProvider({
  value,
  children,
}: {
  value: Promise<ViewerState>;
  children: ReactNode;
}) {
  return <ViewerContext value={value}>{children}</ViewerContext>;
}

export function useViewer(): ViewerState {
  const promise = use(ViewerContext);
  if (!promise) throw new Error("useViewer outside ViewerProvider");
  return use(promise);
}
