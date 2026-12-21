export type RecheckRequested = {
  organizationId: string;
  targetType: "post" | "comment" | "profile";
  targetId: string;
  version: string;
};

/** Every event the app sends to Inngest, by name. */
export type Events = {
  "moderation/recheck.requested": { data: RecheckRequested };
  // Infra smoke (Task 1); removed once the preview run is verified.
  "diagnostics/ping": { data: Record<string, never> };
};
