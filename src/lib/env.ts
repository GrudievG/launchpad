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
  })
  .superRefine((e, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    const onVercel = e.VERCEL_ENV !== undefined;
    const production = e.VERCEL_ENV === "production";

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
  });

export type ServerEnv = z.infer<typeof schema>;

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

export const env: ServerEnv =
  process.env.SKIP_ENV_VALIDATION === "1"
    ? (process.env as unknown as ServerEnv)
    : parseServerEnv(process.env);
