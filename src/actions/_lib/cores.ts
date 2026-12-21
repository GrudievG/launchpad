// Framework-free action cores: `(headers, input) => ActionResult`. The
// "use server" wrappers in src/actions/*.ts pass `await headers()` and handle
// `redirect`; integration tests call the cores directly.
import { z } from "zod";
import { auth } from "@/server/auth/auth";
import { asOrgId } from "@/server/db/tenant";
import { createOrganization } from "@/server/org/create";
import { renameOrganization } from "@/server/org/queries";
import { orgTag } from "@/lib/cache-tags";
import { defineAction } from "./define-action";
import type { PublicActionResult } from "./define-public-action";

/** Org name, trimmed, 1–80 chars; human copy instead of zod's defaults. */
const orgName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(80, "Name must be 80 characters or fewer.");

export const createOrgInput = z.object({
  name: orgName,
  slug: z.string(),
});

export type CreateOrgInput = z.input<typeof createOrgInput>;

/** ORG-AC-01/02: create the org, make it the active org, go to its admin. */
export const createOrgCore = defineAction(
  { schema: createOrgInput },
  async (ctx, input) => {
    const { org } = await createOrganization(ctx.user.id, input);
    await auth.api.setActiveOrganization({
      headers: ctx.headers,
      body: { organizationId: org.id },
    });
    return { slug: org.slug, redirectTo: `/admin/${org.slug}` };
  },
);

/** Reads `orgSlug` off the raw input for the membership check. */
const orgSlugOf = (input: unknown) => (input as { orgSlug: string }).orgSlug;

/**
 * ORG-AC-05: membership is checked in the DB by defineAction (unknown org or
 * non-member → not_found); only then is the session's active org changed.
 */
export const switchOrgCore = defineAction(
  {
    schema: z.object({ orgSlug: z.string() }),
    org: { slugFrom: orgSlugOf, minRole: "member" },
  },
  async (ctx) => {
    await auth.api.setActiveOrganization({
      headers: ctx.headers,
      body: { organizationId: ctx.org.id },
    });
    return { redirectTo: `/admin/${ctx.org.slug}` };
  },
);

export const renameOrgInput = z
  .object({
    orgSlug: z.string(),
    name: orgName,
  })
  // ORG-AC-07: a `slug` (or any other) key is rejected, not silently dropped.
  .strict();

export type RenameOrgInput = z.input<typeof renameOrgInput>;

const renameOrg = defineAction(
  {
    schema: renameOrgInput,
    org: { slugFrom: orgSlugOf, minRole: "admin" },
  },
  async (ctx, input) => {
    await renameOrganization(asOrgId(ctx.org.id), input.name);
    return { name: input.name, orgId: ctx.org.id };
  },
);

/**
 * ORG-AC-10: Admin/Owner only (a member gets not_found); name only. Returns
 * the org tag to expire: public pages cache the name (design §5.6).
 */
export async function renameOrgCore(
  headers: Headers,
  raw: unknown,
): Promise<PublicActionResult<{ name: string }>> {
  const r = await renameOrg(headers, raw);
  if (!r.ok) return { ...r, tags: [] };
  return {
    ok: true,
    data: { name: r.data.name },
    tags: [orgTag(r.data.orgId)],
  };
}
