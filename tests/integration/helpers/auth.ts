import { rm } from "node:fs/promises";
import { auth, type Session } from "@/server/auth/auth";
import { latestEmailTo } from "@/server/adapters/email";
import type { User } from "@/server/db/schema";

export const BASE_URL = "http://localhost:3000";
const API = `${BASE_URL}/api/auth`;

export function outboxDir(): string {
  const dir = process.env.EMAIL_OUTBOX_DIR;
  if (!dir)
    throw new Error("EMAIL_OUTBOX_DIR is not set for integration tests");
  return dir;
}

/** Empties the file outbox (it is shared by every test in the run). */
export async function clearOutbox(): Promise<void> {
  await rm(outboxDir(), { recursive: true, force: true });
}

/** Request headers carrying the given `Cookie` header (may be empty). */
export function headersWith(cookies = ""): Headers {
  const h = new Headers({ origin: BASE_URL });
  if (cookies) h.set("cookie", cookies);
  return h;
}

/** A JSON POST to `/api/auth<path>` as a same-origin browser would send it. */
export function post(
  path: string,
  cookies = "",
  body: unknown = {},
  extraHeaders: Record<string, string> = {},
): Request {
  const headers = headersWith(cookies);
  headers.set("content-type", "application/json");
  for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
  return new Request(`${API}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

/** Turns a response's `Set-Cookie` headers into a `Cookie` request header. */
export function cookiesFrom(response: Response, previous = ""): string {
  const jar = new Map<string, string>();
  for (const pair of previous.split(";")) {
    const [k, ...v] = pair.trim().split("=");
    if (k) jar.set(k, v.join("="));
  }
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attrs] = line.split(";");
    const [k, ...v] = pair.trim().split("=");
    const value = v.join("=");
    const expired =
      value === "" ||
      attrs.some((a) => /^\s*max-age=0\s*$/i.test(a)) ||
      attrs.some(
        (a) =>
          /^\s*expires=/i.test(a) &&
          new Date(a.split("=")[1]).getTime() < Date.now(),
      );
    if (expired) jar.delete(k);
    else jar.set(k, value);
  }
  return [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
}

export async function requestMagicLink(
  email: string,
  opts: { callbackURL?: string; ip?: string; cookies?: string } = {},
): Promise<Response> {
  const extra: Record<string, string> = {};
  if (opts.ip) extra["x-forwarded-for"] = opts.ip;
  return auth.handler(
    post(
      "/sign-in/magic-link",
      opts.cookies ?? "",
      { email, callbackURL: opts.callbackURL ?? "/" },
      extra,
    ),
  );
}

/** Opens the newest magic link sent to `email` (from the file outbox). */
export async function openLatestMagicLink(
  email: string,
  cookies = "",
): Promise<{ response: Response; cookies: string }> {
  const mail = await latestEmailTo(outboxDir(), email);
  if (!mail) throw new Error(`no email to ${email} in the outbox`);
  const match = mail.text.match(/https?:\/\/\S+/);
  if (!match) throw new Error(`no link in the email to ${email}`);
  const response = await auth.handler(
    new Request(match[0], { method: "GET", headers: headersWith(cookies) }),
  );
  return { response, cookies: cookiesFrom(response, cookies) };
}

export async function sessionFor(cookies: string): Promise<Session | null> {
  return auth.api.getSession({ headers: headersWith(cookies) });
}

/** Full magic-link round trip; returns the browser's cookies and the user. */
export async function signIn(
  email: string,
): Promise<{ cookies: string; user: User }> {
  const requested = await requestMagicLink(email);
  if (requested.status !== 200)
    throw new Error(`magic link request failed: ${requested.status}`);
  const { cookies } = await openLatestMagicLink(email.trim().toLowerCase());
  const session = await sessionFor(cookies);
  if (!session) throw new Error(`sign-in for ${email} produced no session`);
  return { cookies, user: session.user as User };
}
