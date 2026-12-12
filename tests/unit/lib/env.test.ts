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
        ...upstash,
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
      ...upstash,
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
});
