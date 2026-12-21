import type { Tx } from "@/server/db/client";
import type { OrgId } from "@/server/db/tenant";

/**
 * Moderation step injected into every content write (design §5.2). Runs
 * inside the write's transaction, writes its own check rows, and decides the
 * content's state. Task 4 provides the real pipeline.
 */
export type ModerateFn = (
  tx: Tx,
  input: {
    orgId: OrgId;
    kind: "post" | "comment" | "official";
    targetId: string;
    text: string;
    /** Content version: String(updatedAt.getTime()). */
    version: string;
    user: { id: string; createdAt: Date };
  },
) => Promise<{ state: "published" | "pending"; recheck: boolean }>;

export type ModerationDeps = { moderate: ModerateFn };
