import { DrizzleQueryError } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}));
vi.mock("@sentry/nextjs", () => sentry);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  sentry.init.mockReset();
});

describe("browser Sentry (instrumentation-client)", () => {
  it("installs a beforeSend that drops DrizzleQueryError params", async () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SENTRY_DSN",
      "https://public@o0.ingest.sentry.io/0",
    );
    await import("@/instrumentation-client");

    expect(sentry.init).toHaveBeenCalledTimes(1);
    const { beforeSend } = sentry.init.mock.calls[0]![0] as {
      beforeSend: (e: unknown) => unknown;
    };
    const message = new DrizzleQueryError("select 1", ["alice@example.com"])
      .message;

    const out = beforeSend({ message });

    expect(out).toEqual({ message: "Failed query: select 1" });
  });

  it("installs a beforeBreadcrumb that drops console breadcrumbs", async () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SENTRY_DSN",
      "https://public@o0.ingest.sentry.io/0",
    );
    await import("@/instrumentation-client");

    const { beforeBreadcrumb } = sentry.init.mock.calls[0]![0] as {
      beforeBreadcrumb: (b: unknown) => unknown;
    };
    expect(
      beforeBreadcrumb({ category: "console", message: "x\nparams: secret" }),
    ).toBeNull();
    const click = { category: "ui.click", message: "button" };
    expect(beforeBreadcrumb(click)).toBe(click);
  });
});
