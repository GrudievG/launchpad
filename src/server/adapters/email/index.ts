import { env } from "@/lib/env";
import { consoleTransport } from "./console";
import { fileTransport } from "./file";
import { resendTransport } from "./resend";
import type { Email, EmailTransport } from "./types";

export type { Email, EmailTransport } from "./types";
export { latestEmailTo, readOutbox } from "./outbox";

function selectTransport(): EmailTransport {
  switch (env.EMAIL_TRANSPORT) {
    case "console":
      return consoleTransport;
    case "file":
      return fileTransport(env.EMAIL_OUTBOX_DIR!);
    case "resend":
      return resendTransport(env.RESEND_API_KEY!);
  }
}

export async function sendEmail(email: Email): Promise<void> {
  await selectTransport().send(email);
}
