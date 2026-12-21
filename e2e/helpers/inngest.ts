/** Pinned Inngest dev server (CLI) version; playwright.config.ts starts it. */
export const INNGEST_CLI_VERSION = "1.58.0";
export const INNGEST_DEV_URL = "http://localhost:8288";

/** Sends one event to the dev server and returns its event id. */
export async function sendDevEvent(
  name: string,
  data: Record<string, unknown>,
): Promise<string> {
  const res = await fetch(`${INNGEST_DEV_URL}/e/test`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, data }),
  });
  if (!res.ok) throw new Error(`dev server event send: HTTP ${res.status}`);
  const body = (await res.json()) as { ids?: string[] };
  const id = body.ids?.[0];
  if (!id)
    throw new Error(`dev server returned no event id: ${JSON.stringify(body)}`);
  return id;
}

type Run = { status: string; output: unknown };

/** Polls the dev server until the event's first run finishes (or times out). */
export async function waitForRun(
  eventId: string,
  { timeoutMs }: { timeoutMs: number },
): Promise<Run> {
  const deadline = Date.now() + timeoutMs;
  let last: unknown = null;
  for (;;) {
    const res = await fetch(`${INNGEST_DEV_URL}/v1/events/${eventId}/runs`);
    if (res.ok) {
      const body = (await res.json()) as { data?: Run[] };
      last = body;
      const run = body.data?.[0];
      if (run && !["Running", "Queued"].includes(run.status)) return run;
    }
    if (Date.now() > deadline)
      throw new Error(
        `no finished run for event ${eventId} within ${timeoutMs}ms; last: ${JSON.stringify(last)}`,
      );
    await new Promise((r) => setTimeout(r, 250));
  }
}
