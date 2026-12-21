import { eventType } from "inngest";
import { z } from "zod";

// Inngest v4 types events through eventType() (EventSchemas is gone): the
// same object is the function trigger (typed `event.data`) and builds the
// events we send (`.create()` checks the data against the schema's type).

export const recheckRequestedSchema = z.object({
  organizationId: z.string(),
  targetType: z.enum(["post", "comment", "profile"]),
  targetId: z.string(),
  version: z.string(),
});
export type RecheckRequested = z.infer<typeof recheckRequestedSchema>;

export const recheckRequested = eventType("moderation/recheck.requested", {
  schema: recheckRequestedSchema,
});

/** Every event the app sends to Inngest, by name. */
export const eventTypes = {
  [recheckRequested.name]: recheckRequested,
} as const;

export type Events = {
  [N in keyof typeof eventTypes]: {
    data: z.infer<(typeof eventTypes)[N]["schema"]>;
  };
};
