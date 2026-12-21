import { z } from "zod";

// Empty strings count as missing.
const blankToUndefined = (v: unknown) => (v === "" ? undefined : v);
const opt = <T extends z.ZodType>(schema: T) =>
  z.preprocess(blankToUndefined, schema.optional());
const req = <T extends z.ZodType>(schema: T) =>
  z.preprocess(blankToUndefined, schema);

const schema = z
  .object({
    DATABASE_URL: req(z.string().min(1)),
    BETTER_AUTH_SECRET: req(z.string().min(32)),
    BETTER_AUTH_URL: opt(z.string().url()),
    VERCEL_ENV: opt(z.enum(["production", "preview", "development"])),
    VERCEL_URL: opt(z.string()),
    GITHUB_CLIENT_ID: req(z.string().min(1)),
    GITHUB_CLIENT_SECRET: req(z.string().min(1)),
    GOOGLE_CLIENT_ID: req(z.string().min(1)),
    GOOGLE_CLIENT_SECRET: req(z.string().min(1)),
    EMAIL_TRANSPORT: req(z.enum(["console", "file", "resend"])),
    EMAIL_FROM: req(z.string().min(1)),
    EMAIL_OUTBOX_DIR: opt(z.string()),
    RESEND_API_KEY: opt(z.string()),
    RATE_LIMIT_BACKEND: req(z.enum(["memory", "upstash"])),
    UPSTASH_REDIS_REST_URL: opt(z.string().url()),
    UPSTASH_REDIS_REST_TOKEN: opt(z.string()),
    MODERATION_PROVIDER: req(z.enum(["openai", "fake"])),
    OPENAI_API_KEY: opt(z.string()),
    INNGEST_EVENT_KEY: opt(z.string()),
    INNGEST_SIGNING_KEY: opt(z.string()),
    INNGEST_DEV: opt(z.literal("1")),
    // Inngest branch environment of a preview; set per deployment by preview.yml.
    INNGEST_ENV: opt(z.string()),
    // Shrinks the re-check job's backoffs so e2e can watch a re-check (local/CI only).
    MODERATION_RECHECK_BACKOFF_SCALE: opt(z.coerce.number().gt(0).lte(1)),
    // Sentry (all optional). No DSN: reportError logs to console.error and
    // Sentry is not initialised. NEXT_PUBLIC_SENTRY_DSN is the same value for
    // the browser; it is inlined at build time and read statically by
    // src/instrumentation-client.ts (the browser cannot import this module).
    SENTRY_DSN: opt(z.string().url()),
    NEXT_PUBLIC_SENTRY_DSN: opt(z.string().url()),
    // Build-time only (source-map upload in next.config.ts, which reads them
    // from process.env because it loads before the app env can be validated).
    SENTRY_ORG: opt(z.string()),
    SENTRY_PROJECT: opt(z.string()),
    SENTRY_AUTH_TOKEN: opt(z.string()),
  })
  .superRefine((e, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    const onVercel = e.VERCEL_ENV !== undefined;
    const production = e.VERCEL_ENV === "production";

    // Previews derive the auth base URL from VERCEL_URL (known only at deploy
    // time); everywhere else it must be explicit (design §4.6).
    const previewWithUrl = e.VERCEL_ENV === "preview" && !!e.VERCEL_URL;
    if (!e.BETTER_AUTH_URL && !previewWithUrl)
      issue(
        "BETTER_AUTH_URL",
        "required unless VERCEL_ENV is 'preview' and VERCEL_URL is set",
      );

    if (production && e.EMAIL_TRANSPORT !== "resend")
      issue("EMAIL_TRANSPORT", "must be 'resend' in production");
    if (e.EMAIL_TRANSPORT === "resend" && !production)
      issue("EMAIL_TRANSPORT", "'resend' is only allowed in production");
    if (e.EMAIL_TRANSPORT === "resend" && !e.RESEND_API_KEY)
      issue("RESEND_API_KEY", "required when EMAIL_TRANSPORT is 'resend'");
    if (onVercel && e.EMAIL_TRANSPORT === "file")
      issue("EMAIL_TRANSPORT", "'file' is not allowed on Vercel");
    if (e.EMAIL_TRANSPORT === "file" && !e.EMAIL_OUTBOX_DIR)
      issue("EMAIL_OUTBOX_DIR", "required when EMAIL_TRANSPORT is 'file'");

    if (production && e.RATE_LIMIT_BACKEND !== "upstash")
      issue("RATE_LIMIT_BACKEND", "must be 'upstash' in production");
    if (onVercel && e.RATE_LIMIT_BACKEND === "memory")
      issue("RATE_LIMIT_BACKEND", "'memory' is not allowed on Vercel");
    if (e.RATE_LIMIT_BACKEND === "upstash") {
      if (!e.UPSTASH_REDIS_REST_URL)
        issue(
          "UPSTASH_REDIS_REST_URL",
          "required when RATE_LIMIT_BACKEND is 'upstash'",
        );
      if (!e.UPSTASH_REDIS_REST_TOKEN)
        issue(
          "UPSTASH_REDIS_REST_TOKEN",
          "required when RATE_LIMIT_BACKEND is 'upstash'",
        );
    }

    // MOD-AC-09: the scripted fake classifier never runs on a deployment.
    if (onVercel && e.MODERATION_PROVIDER === "fake")
      issue("MODERATION_PROVIDER", "'fake' is not allowed on Vercel");
    if (e.MODERATION_PROVIDER === "openai" && !e.OPENAI_API_KEY)
      issue("OPENAI_API_KEY", "required when MODERATION_PROVIDER is 'openai'");

    if (onVercel) {
      if (e.INNGEST_DEV)
        issue("INNGEST_DEV", "not allowed on Vercel (local dev server only)");
      if (!e.INNGEST_EVENT_KEY)
        issue("INNGEST_EVENT_KEY", "required on Vercel");
      if (!e.INNGEST_SIGNING_KEY)
        issue("INNGEST_SIGNING_KEY", "required on Vercel");
      // Deployments come from CI without Git metadata, so the branch
      // environment name is passed explicitly (preview.yml).
      if (e.VERCEL_ENV === "preview" && !e.INNGEST_ENV)
        issue(
          "INNGEST_ENV",
          "required on previews (Inngest branch environment)",
        );
      if (production && e.INNGEST_ENV)
        issue("INNGEST_ENV", "not allowed in production");
      if (e.MODERATION_RECHECK_BACKOFF_SCALE !== undefined)
        issue(
          "MODERATION_RECHECK_BACKOFF_SCALE",
          "not allowed on Vercel (local/CI tests only)",
        );
    }
  });

export type ServerEnv = z.infer<typeof schema>;

/** Better Auth base URL; parseServerEnv guarantees one of the two is set. */
export function authBaseURL(e: ServerEnv): string {
  if (e.BETTER_AUTH_URL) return e.BETTER_AUTH_URL;
  if (e.VERCEL_URL) return `https://${e.VERCEL_URL}`;
  throw new Error("BETTER_AUTH_URL or VERCEL_URL must be set");
}

export function parseServerEnv(
  raw: Record<string, string | undefined>,
): ServerEnv {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const lines = result.error.issues.map(
    (i) => `  ${i.path.join(".") || "(env)"}: ${i.message}`,
  );
  throw new Error(`Invalid environment variables:\n${lines.join("\n")}`);
}

export const env: ServerEnv = parseServerEnv(process.env);
