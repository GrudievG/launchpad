import { env } from "@/lib/env";
import { inngest } from "@/server/adapters/jobs";
import { classify } from "@/server/adapters/moderation";

/**
 * Infra smoke (M1.2 Task 1): proves the serve route, the Inngest sync and the
 * classifier from inside a job. Removed once verified on a preview.
 */
export const diagnosticsPing = inngest.createFunction(
  { id: "diagnostics-ping", triggers: [{ event: "diagnostics/ping" }] },
  async ({ step, logger }) => {
    return step.run("classify", async () => {
      const result = await classify("Launchpad infra smoke: hello", {
        timeoutMs: 5000,
        phase: "job",
      });
      const output = {
        flagged: result.flagged,
        provider: env.MODERATION_PROVIDER,
        region: env.VERCEL_REGION ?? null,
      };
      logger.info("diagnostics/ping classified", output);
      return output;
    });
  },
);
