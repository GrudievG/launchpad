import { moderationRecheck } from "./moderation-recheck";

/** Every Inngest function, served by src/app/api/inngest/route.ts. */
export const functions = [moderationRecheck];
