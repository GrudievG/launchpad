"use client";

import { useParams } from "next/navigation";
import { ButtonLink } from "@/components/primitives";

/**
 * Post not found (UI spec "Board states"): unknown, deleted, another org's,
 * or a held post seen by a stranger (POST-EC-04/10). Next adds noindex; the
 * status may be 200 while streaming (ADR-0012).
 */
export default function PostNotFound() {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
      <h1 className="text-xl font-semibold">This idea doesn&apos;t exist</h1>
      <p className="text-muted-foreground text-[15px]">
        It may have been removed, or the link is wrong.
      </p>
      <div className="mt-3">
        <ButtonLink variant="outline" href={`/${orgSlug}`}>
          Back to all ideas
        </ButtonLink>
      </div>
    </main>
  );
}
