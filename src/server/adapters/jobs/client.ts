import { Inngest } from "inngest";
import { env, type ServerEnv } from "@/lib/env";

/** Client options from the validated env (exported for tests). */
export function inngestClientOptions(e: ServerEnv) {
  return {
    id: "launchpad",
    eventKey: e.INNGEST_EVENT_KEY,
    // v4: the signing key lives on the client, not on serve().
    signingKey: e.INNGEST_SIGNING_KEY,
    isDev: e.INNGEST_DEV === "1",
    // Previews sync into the Inngest branch environment named after the git
    // branch (INNGEST_ENV, set by preview.yml); production uses the key's own
    // environment.
    env: e.VERCEL_ENV === "preview" ? e.INNGEST_ENV : undefined,
  };
}

export const inngest = new Inngest(inngestClientOptions(env));
