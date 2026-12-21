import { expect, test } from "@playwright/test";
import { sendDevEvent, waitForRun } from "./helpers/inngest";

test("infra: diagnostics/ping runs to Completed on the Inngest dev server", async () => {
  const eventId = await sendDevEvent("diagnostics/ping", {});
  const run = await waitForRun(eventId, { timeoutMs: 30_000 });
  expect(run.status).toBe("Completed");
  expect(run.output).toMatchObject({ flagged: false, provider: "fake" });
});
