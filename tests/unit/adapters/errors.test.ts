import { afterEach, describe, expect, it, vi } from "vitest";
import { format } from "node:util";
import { DrizzleQueryError } from "drizzle-orm";
import {
  reportError,
  setErrorReporterForTests,
} from "@/server/adapters/errors";
import { initSentryServer } from "@/server/adapters/errors/sentry";

const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  init: vi.fn(),
  isInitialized: vi.fn(() => true),
}));
vi.mock("@sentry/nextjs", () => sentry);

// The real env object, made writable per test.
const mockEnv = vi.hoisted(() => ({
  SENTRY_DSN: undefined as string | undefined,
}));
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...actual,
    env: new Proxy(actual.env, {
      get: (target, key) =>
        key === "SENTRY_DSN" ? mockEnv.SENTRY_DSN : Reflect.get(target, key),
    }),
  };
});

afterEach(() => {
  setErrorReporterForTests(null);
  mockEnv.SENTRY_DSN = undefined;
  sentry.captureException.mockReset();
  vi.restoreAllMocks();
});

describe("reportError", () => {
  it("reportError writes one structured console.error with the context", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    reportError(new Error("boom"), { op: "vote", orgId: "o1" });
    expect(spy).toHaveBeenCalledTimes(1);
    const entry = JSON.parse(String(spy.mock.calls[0]![0]));
    expect(entry).toMatchObject({
      level: "error",
      error: { name: "Error", message: "boom" },
      context: { op: "vote", orgId: "o1" },
    });
  });

  it("never throws, even for non-Error values and unserializable context", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => reportError("plain string", { circular })).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("routes to the test override when set", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const seen: unknown[] = [];
    setErrorReporterForTests((err, context) => seen.push([err, context]));
    reportError("x", { a: 1 });
    expect(seen).toEqual([["x", { a: 1 }]]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("reportError calls Sentry.captureException with the context as extra when SENTRY_DSN is set, and always writes the console.error line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error("boom");

    mockEnv.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    reportError(err, { op: "vote", orgId: "o1" });
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(sentry.captureException).toHaveBeenCalledWith(err, {
      extra: { op: "vote", orgId: "o1" },
    });
    // Logged too, so Vercel logs keep it during a Sentry outage.
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(spy.mock.calls[0]![0]))).toMatchObject({
      error: { message: "boom" },
      context: { op: "vote", orgId: "o1" },
    });

    mockEnv.SENTRY_DSN = undefined;
    reportError(err, { op: "vote", orgId: "o1" });
    expect(sentry.captureException).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("falls back to console.error when SENTRY_DSN is set but Sentry was never initialised (scripts)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockEnv.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    sentry.isInitialized.mockReturnValueOnce(false);
    reportError(new Error("boom"), { op: "seed" });
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("never throws when Sentry.captureException throws; the console line is still written", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockEnv.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    sentry.captureException.mockImplementationOnce(() => {
      throw new Error("transport down");
    });
    expect(() => reportError(new Error("boom"), { op: "x" })).not.toThrow();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("personal data in error messages", () => {
  const query = 'update "user" set "name" = $1 where "email" = $2';
  const queryError = () =>
    new DrizzleQueryError(
      query,
      ["Alice Example", "alice@example.com"],
      new Error("connection reset"),
    );

  it("keeps DrizzleQueryError params out of the console line", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    reportError(queryError(), { op: "save-name" });

    const line = String(spy.mock.calls[0]![0]);
    expect(line).not.toContain("Alice Example");
    expect(line).not.toContain("alice@example.com");
    expect(line).not.toContain("params:");
    expect(JSON.parse(line)).toMatchObject({
      error: { message: `Failed query: ${query}` },
      context: { op: "save-name" },
    });
  });

  it("initSentryServer installs a beforeSend that drops the params", () => {
    mockEnv.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    initSentryServer();
    const options = sentry.init.mock.calls[0]![0] as {
      beforeSend: (e: unknown) => unknown;
    };
    const message = queryError().message;

    const out = options.beforeSend({
      exception: { values: [{ type: "Error", value: message }] },
      extra: { params: ["Alice Example"] },
    });

    expect(JSON.stringify(out)).not.toContain("Alice Example");
    expect(out).toEqual({
      exception: {
        values: [{ type: "Error", value: `Failed query: ${query}` }],
      },
      extra: {},
    });
  });

  it("initSentryServer installs a beforeBreadcrumb that drops console breadcrumbs", () => {
    mockEnv.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
    initSentryServer();
    const options = sentry.init.mock.calls.at(-1)![0] as {
      beforeBreadcrumb: (b: unknown) => unknown;
    };
    const err = queryError();
    expect(
      options.beforeBreadcrumb({
        category: "console",
        message: format(err),
        data: { arguments: [err] },
      }),
    ).toBeNull();
    const nav = { category: "navigation", data: { to: "/acme" } };
    expect(options.beforeBreadcrumb(nav)).toBe(nav);
  });
});
