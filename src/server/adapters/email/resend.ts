import { Resend } from "resend";
import { env } from "@/lib/env";
import type { EmailTransport } from "./types";

export function resendTransport(apiKey: string): EmailTransport {
  const client = new Resend(apiKey);
  return {
    async send(email) {
      const { error } = await client.emails.send({
        from: env.EMAIL_FROM,
        to: email.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });
      if (error) throw new Error(`Resend failed: ${error.message}`);
    },
  };
}
