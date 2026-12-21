import { z } from "zod";
import { cleanText } from "@/lib/text";
import { hasRole } from "@/server/auth/roles";
import type { Org } from "@/server/db/schema";
import { tenant, type OrgId } from "@/server/db/tenant";
import { parseOrThrow } from "@/server/posts/schemas";

export const MAX_BLOCKED_WORDS = 200;
export const MAX_BLOCKED_WORD_LENGTH = 40;

/** Trimmed, lowercased, unique, blanks dropped (design §5.2, my call). */
const normaliseBlocklist = (words: string[]): string[] => [
  ...new Set(
    words.map((w) => cleanText(w).toLowerCase()).filter((w) => w !== ""),
  ),
];

/**
 * Moderation settings (MOD-AC-08). M1.2 offers Automatic and Off only:
 * `approve_all` is rejected until M1.3 (MOD-AC-11).
 */
export const moderationSettingsInput = z.object({
  mode: z.enum(["auto", "off"], {
    message: "Choose Automatic or Off.",
  }),
  blocklist: z
    .array(z.string())
    .transform(normaliseBlocklist)
    .pipe(
      z
        .array(
          z.string().max(MAX_BLOCKED_WORD_LENGTH, {
            message: `Blocked words can be up to ${MAX_BLOCKED_WORD_LENGTH} characters.`,
          }),
        )
        .max(MAX_BLOCKED_WORDS, {
          message: `Block up to ${MAX_BLOCKED_WORDS} words.`,
        }),
    ),
});

export type ModerationSettings = z.output<typeof moderationSettingsInput>;

/**
 * What the settings card shows (MOD-AC-08): only Admin/Owner may edit, a
 * member gets the same values read-only. `approve_all` shows as Automatic
 * until M1.3 (MOD-AC-11).
 */
export function moderationSettingsView(
  org: Pick<Org, "moderationMode" | "wordBlocklist">,
  role: string,
): { editable: boolean; mode: "auto" | "off"; blocklist: string[] } {
  return {
    editable: hasRole(role, "admin"),
    mode: org.moderationMode === "off" ? "off" : "auto",
    blocklist: org.wordBlocklist,
  };
}

/**
 * Saves the org's mode and blocklist; the next check uses them (MOD-AC-08).
 * Existing pending content stays pending (MOD-EC-04): nothing is republished.
 */
export async function updateModerationSettings(
  orgId: OrgId,
  input: { mode: "auto" | "off"; blocklist: string[] },
): Promise<ModerationSettings> {
  const parsed = parseOrThrow(moderationSettingsInput, input);
  const org = await tenant(orgId).organization.update({
    moderationMode: parsed.mode,
    wordBlocklist: parsed.blocklist,
  });
  return {
    mode: org.moderationMode === "off" ? "off" : "auto",
    blocklist: org.wordBlocklist,
  };
}
