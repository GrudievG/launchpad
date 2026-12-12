import { resolve } from "node:path";
import { latestEmailTo } from "../../src/server/adapters/email/outbox";

/** Must match EMAIL_OUTBOX_DIR in playwright.config.ts (relative to the repo root). */
export const OUTBOX_DIR = resolve(process.cwd(), "test-results/outbox");

/** Polls the file outbox for the latest email to `email` and returns its first URL. */
export async function waitForMagicLink(
  email: string,
  timeoutMs = 10_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const mail = await latestEmailTo(OUTBOX_DIR, email);
    const url = mail?.text.match(/https?:\/\/\S+/)?.[0];
    if (url) return url;
    if (Date.now() > deadline)
      throw new Error(`no magic link email to ${email} within ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, 200));
  }
}
