// Framework-free action cores: `(headers, input) => ActionResult`. The
// "use server" wrappers in src/actions/*.ts pass `await headers()` and handle
// `redirect`; integration tests call the cores directly.
import { z } from "zod";
import { auth } from "@/server/auth/auth";
import { createOrganization } from "@/server/org/create";
import { defineAction } from "./define-action";

export const createOrgInput = z.object({
  name: z.string().trim().min(1).max(80),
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
