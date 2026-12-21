import type { Metadata } from "next";
import { plainText } from "@/lib/plain-text";
import { boardSubtitle } from "./board-copy";
import type { PostPage } from "./post-page";

const DESCRIPTION_LENGTH = 155;

/** The first 155 plain-text characters of a Markdown body (POST-AC-10). */
export function metaDescription(body: string): string {
  return plainText(body).slice(0, DESCRIPTION_LENGTH).trimEnd();
}

/**
 * Post page metadata (POST-AC-10, design §5.11): title and description;
 * held posts are noindex (POST-EC-04). Not found keeps the not-found page's
 * own metadata (noindex, ADR-0012).
 */
export function postMetadata(page: PostPage): Metadata {
  if (page.kind === "not_found") return {};
  const { data, org } = page;
  const description = metaDescription(data.body) || boardSubtitle(org.name);
  const meta: Metadata = {
    title: `${data.title} · ${org.name}`,
    description,
  };
  if (page.kind === "held") meta.robots = { index: false, follow: false };
  return meta;
}
