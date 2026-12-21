import { expect, type BrowserContext, type Page } from "@playwright/test";
import { latestEmailTo } from "../../src/server/adapters/email/outbox";
import { OUTBOX_DIR, waitForMagicLink } from "./outbox";

const withIp = new WeakSet<BrowserContext>();

/**
 * Gives this browser context its own client IP (X-Forwarded-For), once.
 * Every test signs in from localhost, and the auth limits are per IP
 * (Better Auth's magic-link verify: 5 a minute; AUTH-EC-07: 10 links an
 * hour), so a shared IP would trip them across the suite. Each context is
 * a different visitor, as in real use.
 */
export async function giveOwnClientIp(context: BrowserContext): Promise<void> {
  if (withIp.has(context)) return;
  withIp.add(context);
  const octet = () => Math.floor(Math.random() * 254) + 1;
  await context.setExtraHTTPHeaders({
    "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}`,
  });
}

/** First URL of the latest email to `email`, or null. */
async function currentLink(email: string): Promise<string | null> {
  const mail = await latestEmailTo(OUTBOX_DIR, email);
  return mail?.text.match(/https?:\/\/\S+/)?.[0] ?? null;
}

/** Polls the outbox until a link other than `previous` arrives for `email`. */
async function waitForNewLink(
  email: string,
  previous: string | null,
  timeoutMs = 10_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const link = await waitForMagicLink(email, timeoutMs);
    if (link !== previous) return link;
    if (Date.now() > deadline)
      throw new Error(`no new magic link to ${email} within ${timeoutMs}ms`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/**
 * Requests a magic link for `email` on the sign-in page and returns it
 * (always a fresh one: an earlier link to the same address is skipped).
 * Stays on the current /login page if already there (e.g. after a redirect
 * that carries returnTo); otherwise opens /login.
 */
export async function requestMagicLink(
  page: Page,
  email: string,
): Promise<string> {
  await giveOwnClientIp(page.context());
  if (!new URL(page.url(), "http://x").pathname.startsWith("/login"))
    await page.goto("/login");
  const previous = await currentLink(email);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(
    page.getByText(`Check your email for a sign-in link to ${email}`),
  ).toBeVisible();
  return waitForNewLink(email, previous);
}

/** Signs in through the file outbox; the link lands on the login returnTo. */
export async function signInViaOutbox(
  page: Page,
  email: string,
): Promise<void> {
  await page.goto(await requestMagicLink(page, email));
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}
