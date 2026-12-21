import { afterEach, describe, expect, it, vi } from "vitest";
import {
  reportError,
  setErrorReporterForTests,
} from "@/server/adapters/errors";

afterEach(() => {
  setErrorReporterForTests(null);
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
});
