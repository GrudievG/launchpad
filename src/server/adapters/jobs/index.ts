import { inngest } from "./client";
import { eventTypes, type Events } from "./events";

export { inngest } from "./client";
export { recheckRequested } from "./events";
export type { Events, RecheckRequested } from "./events";

type OutgoingEvent = { id: string; name: string; data: unknown };
export type JobSender = (event: OutgoingEvent) => Promise<void>;

let override: JobSender | null = null;

export function setJobSenderForTests(fn: JobSender | null): void {
  override = fn;
}

/**
 * Sends one event to Inngest. `id` is the idempotency key (Inngest drops
 * duplicates within 24 h). Throws if the send fails; callers report and
 * fail closed.
 */
export async function sendEvent<N extends keyof Events>(
  name: N,
  data: Events[N]["data"],
  opts: { id: string },
): Promise<void> {
  const event = { id: opts.id, name, data };
  if (override) return override(event);
  // The typed event type builds the payload (Inngest v4 typing).
  await inngest.send(eventTypes[name].create(data, { id: opts.id }));
}
