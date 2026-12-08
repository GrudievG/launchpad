export type Email = { to: string; subject: string; html: string; text: string };

export type EmailTransport = { send(email: Email): Promise<void> };
