import { describe, expect, it } from "vitest";
import { authBaseURL, parseServerEnv, type ServerEnv } from "@/lib/env";

const base = {
  DATABASE_URL: "postgres://x",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  GITHUB_CLIENT_ID: "a",
  GITHUB_CLIENT_SECRET: "b",
  GOOGLE_CLIENT_ID: "c",
  GOOGLE_CLIENT_SECRET: "d",
  EMAIL_FROM: "Launchpad <noreply@example.com>",
  EMAIL_TRANSPORT: "console",
  RATE_LIMIT_BACKEND: "memory",
  MODERATION_PROVIDER: "fake",
};
const noUrl: Record<string, string | undefined> = {
  ...base,
  BETTER_AUTH_URL: undefined,
};
const upstash = {
  RATE_LIMIT_BACKEND: "upstash",
  UPSTASH_REDIS_REST_URL: "https://u",
  UPSTASH_REDIS_REST_TOKEN: "t",
};
// What every Vercel environment needs besides upstash (M1.2).
const vercel = {
  ...upstash,
  MODERATION_PROVIDER: "openai",
  OPENAI_API_KEY: "sk-test",
  INNGEST_EVENT_KEY: "evt",
  INNGEST_SIGNING_KEY: "signkey",
};

describe("parseServerEnv", () => {
  it("AUTH-AC-10: production requires the resend transport", () =>
    expect(() =>
      parseServerEnv({ ...base, VERCEL_ENV: "production", ...upstash }),
    ).toThrow(/EMAIL_TRANSPORT/));
  it("AUTH-AC-10: resend transport is refused outside production", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "k",
      }),
    ).toThrow(/EMAIL_TRANSPORT/));
  it("AUTH-AC-10: file transport is refused on any Vercel environment", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "preview",
        EMAIL_TRANSPORT: "file",
        EMAIL_OUTBOX_DIR: "/tmp/o",
        ...upstash,
      }),
    ).toThrow(/EMAIL_TRANSPORT/));
  it("file transport requires EMAIL_OUTBOX_DIR", () =>
    expect(() => parseServerEnv({ ...base, EMAIL_TRANSPORT: "file" })).toThrow(
      /EMAIL_OUTBOX_DIR/,
    ));
  it("memory rate limiter is refused on any Vercel environment", () =>
    expect(() => parseServerEnv({ ...base, VERCEL_ENV: "preview" })).toThrow(
      /RATE_LIMIT_BACKEND/,
    ));
  it("upstash backend requires url and token", () =>
    expect(() =>
      parseServerEnv({ ...base, RATE_LIMIT_BACKEND: "upstash" }),
    ).toThrow(/UPSTASH_REDIS_REST_URL/));
  it("accepts a valid local config", () =>
    expect(parseServerEnv(base).EMAIL_TRANSPORT).toBe("console"));
  it("accepts production with resend and upstash", () =>
    expect(
      parseServerEnv({
        ...base,
        VERCEL_ENV: "production",
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "k",
        ...vercel,
      }).VERCEL_ENV,
    ).toBe("production"));
  it("BETTER_AUTH_URL is required in production", () => {
    expect(() =>
      parseServerEnv({
        ...noUrl,
        VERCEL_ENV: "production",
        VERCEL_URL: "launchpad.vercel.app",
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "k",
        ...upstash,
      }),
    ).toThrow(/BETTER_AUTH_URL/);
  });
  it("BETTER_AUTH_URL is required locally", () => {
    expect(() => parseServerEnv(noUrl)).toThrow(/BETTER_AUTH_URL/);
  });
  it("a preview may omit BETTER_AUTH_URL when VERCEL_URL is set", () => {
    const e = parseServerEnv({
      ...noUrl,
      VERCEL_ENV: "preview",
      VERCEL_URL: "launchpad-git-x.vercel.app",
      ...vercel,
      INNGEST_ENV: "feat/x",
    });
    expect(e.BETTER_AUTH_URL).toBeUndefined();
  });
  it("a preview without VERCEL_URL still needs BETTER_AUTH_URL", () => {
    expect(() =>
      parseServerEnv({ ...noUrl, VERCEL_ENV: "preview", ...upstash }),
    ).toThrow(/BETTER_AUTH_URL/);
  });
  it("authBaseURL prefers BETTER_AUTH_URL, else https://VERCEL_URL", () => {
    expect(
      authBaseURL({
        BETTER_AUTH_URL: "https://launchpad.dev",
        VERCEL_URL: "x.vercel.app",
      } as ServerEnv),
    ).toBe("https://launchpad.dev");
    expect(authBaseURL({ VERCEL_URL: "x.vercel.app" } as ServerEnv)).toBe(
      "https://x.vercel.app",
    );
    expect(() => authBaseURL({} as ServerEnv)).toThrow(/BETTER_AUTH_URL/);
  });
  it("treats empty strings as missing", () =>
    expect(() => parseServerEnv({ ...base, DATABASE_URL: "" })).toThrow(
      /DATABASE_URL/,
    ));

  it("MOD-AC-09: MODERATION_PROVIDER=fake is refused when VERCEL_ENV is set", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "preview",
        VERCEL_URL: "x.vercel.app",
        ...vercel,
        MODERATION_PROVIDER: "fake",
      }),
    ).toThrow(/MODERATION_PROVIDER/));
  it("MODERATION_PROVIDER is required", () =>
    expect(() =>
      parseServerEnv({ ...base, MODERATION_PROVIDER: undefined }),
    ).toThrow(/MODERATION_PROVIDER/));
  it("openai moderation requires OPENAI_API_KEY", () =>
    expect(() =>
      parseServerEnv({ ...base, MODERATION_PROVIDER: "openai" }),
    ).toThrow(/OPENAI_API_KEY/));
  it("accepts openai moderation with a key locally", () =>
    expect(
      parseServerEnv({
        ...base,
        MODERATION_PROVIDER: "openai",
        OPENAI_API_KEY: "k",
      }).MODERATION_PROVIDER,
    ).toBe("openai"));
  it("INNGEST_DEV is refused on Vercel", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "preview",
        VERCEL_URL: "x.vercel.app",
        ...vercel,
        INNGEST_DEV: "1",
      }),
    ).toThrow(/INNGEST_DEV/));
  it("INNGEST_DEV only accepts '1'", () =>
    expect(() => parseServerEnv({ ...base, INNGEST_DEV: "true" })).toThrow(
      /INNGEST_DEV/,
    ));
  it.each(["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY"])(
    "%s is required on Vercel",
    (name) =>
      expect(() =>
        parseServerEnv({
          ...base,
          VERCEL_ENV: "preview",
          VERCEL_URL: "x.vercel.app",
          ...vercel,
          [name]: undefined,
        }),
      ).toThrow(new RegExp(name)),
  );
  it("MODERATION_RECHECK_BACKOFF_SCALE is refused on Vercel", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "preview",
        VERCEL_URL: "x.vercel.app",
        ...vercel,
        MODERATION_RECHECK_BACKOFF_SCALE: "0.5",
      }),
    ).toThrow(/MODERATION_RECHECK_BACKOFF_SCALE/));
  it("MODERATION_RECHECK_BACKOFF_SCALE parses to a number in (0, 1] outside Vercel", () => {
    expect(
      parseServerEnv({ ...base, MODERATION_RECHECK_BACKOFF_SCALE: "0.001" })
        .MODERATION_RECHECK_BACKOFF_SCALE,
    ).toBe(0.001);
    expect(
      parseServerEnv({ ...base, MODERATION_RECHECK_BACKOFF_SCALE: "1" })
        .MODERATION_RECHECK_BACKOFF_SCALE,
    ).toBe(1);
    for (const bad of ["2", "0", "-0.5", "abc"])
      expect(() =>
        parseServerEnv({ ...base, MODERATION_RECHECK_BACKOFF_SCALE: bad }),
      ).toThrow(/MODERATION_RECHECK_BACKOFF_SCALE/);
  });
  it("INNGEST_ENV is required on previews (branch environment name)", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "preview",
        VERCEL_URL: "x.vercel.app",
        ...vercel,
      }),
    ).toThrow(/INNGEST_ENV/));
  it("INNGEST_ENV is refused in production", () =>
    expect(() =>
      parseServerEnv({
        ...base,
        VERCEL_ENV: "production",
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "k",
        ...vercel,
        INNGEST_ENV: "main",
      }),
    ).toThrow(/INNGEST_ENV/));
});
