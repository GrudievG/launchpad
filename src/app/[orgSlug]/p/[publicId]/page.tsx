import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotFoundError } from "@/server/errors";
import { getPublicPost } from "@/server/org/queries";

/**
 * Post page stub. M1.1 has no posts, so every id is not found (ORG-EC-06);
 * the not-found page may stream with status 200 (ADR-0012). M1.2 renders
 * the post here.
 */
export default function PublicPostPage({
  params,
}: PageProps<"/[orgSlug]/p/[publicId]">) {
  return (
    <Suspense fallback={null}>
      <PublicPost params={params} />
    </Suspense>
  );
}

async function PublicPost({
  params,
}: {
  params: Promise<{ orgSlug: string; publicId: string }>;
}) {
  const { orgSlug, publicId } = await params;
  try {
    await getPublicPost(orgSlug, publicId);
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
  return null;
}
