import type { EmailTransport } from "./types";

export const consoleTransport: EmailTransport = {
  async send(email) {
    console.info(
      `[email] to=${email.to} subject=${email.subject}\n${email.text}`,
    );
  },
};
