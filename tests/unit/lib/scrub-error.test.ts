import { format } from "node:util";
import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  dropConsoleBreadcrumb,
  scrubErrorText,
  scrubSentryEvent,
  scrubStack,
} from "@/lib/scrub-error";

const PARAMS = ["Secret title", "Alice Example", "alice@example.com"];
const QUERY = 'insert into "posts" ("title", "body") values ($1, $2)';
const DETAIL = "Key (email)=(alice@example.com) already exists.";

function queryError() {
  const pgError = Object.assign(
    new Error("duplicate key value violates unique constraint"),
    { code: "23505", detail: DETAIL },
  );
  return new DrizzleQueryError(QUERY, PARAMS, pgError);
}

function expectNoParams(text: string | undefined) {
  for (const p of PARAMS) expect(text ?? "").not.toContain(p);
  expect(text ?? "").not.toContain("params:");
  expect(text ?? "").not.toContain(DETAIL);
}

describe("scrubErrorText", () => {
  it("cuts a DrizzleQueryError message from \\nparams: onward", () => {
    const scrubbed = scrubErrorText(queryError().message);
    expect(scrubbed).toBe(`Failed query: ${QUERY}`);
    expectNoParams(scrubbed);
  });

  it("cuts util.format(err) — stack plus the inspect block with params and the pg detail — to the first line", () => {
    const formatted = format(queryError());
    expect(formatted).toContain(DETAIL); // the probe: the block is there
    const scrubbed = scrubErrorText(formatted);
    expectNoParams(scrubbed);
    expect(scrubbed).toBe(`DrizzleQueryError: Failed query: ${QUERY}`);
  });

  it("keeps nothing after the marker, even a param that looks like a frame", () => {
    const msg =
      "Failed query: x\nparams: line one\n    at alice@example.com\nmore";
    expect(scrubErrorText(msg)).toBe("Failed query: x");
  });

  it("leaves other messages unchanged", () => {
    expect(scrubErrorText("boom")).toBe("boom");
    expect(scrubErrorText("")).toBe("");
  });
});

describe("scrubStack (console line only)", () => {
  it("keeps the frames of a stack and drops the params", () => {
    const scrubbed = scrubStack(queryError().stack!);
    expectNoParams(scrubbed);
    expect(scrubbed).toContain(`Failed query: ${QUERY}`);
    expect(scrubbed).toMatch(/\n\s+at /);
  });

  it("drops params that span several lines (a body with newlines)", () => {
    const msg =
      "Failed query: x\nparams: line one\nline two\n    at f (a.ts:1:1)";
    expect(scrubStack(msg)).toBe("Failed query: x\n    at f (a.ts:1:1)");
  });
});

describe("dropConsoleBreadcrumb (beforeBreadcrumb)", () => {
  it("drops console breadcrumbs, whose message and data.arguments carry the raw error", () => {
    const err = queryError();
    expect(
      dropConsoleBreadcrumb({
        category: "console",
        level: "error",
        message: format(err),
        data: { arguments: [err], logger: "console" },
      }),
    ).toBeNull();
  });

  it("keeps other breadcrumbs", () => {
    const crumb = { category: "navigation", data: { to: "/acme" } };
    expect(dropConsoleBreadcrumb(crumb)).toBe(crumb);
  });
});

describe("scrubSentryEvent (beforeSend)", () => {
  it("removes params and pg detail from exception values, message, breadcrumbs, extra and contexts", () => {
    const err = queryError();
    const formatted = format(err);
    const event = {
      message: formatted,
      exception: {
        values: [
          { type: "Error", value: err.message },
          { type: "Error", value: "duplicate key" },
        ],
      },
      breadcrumbs: [
        { category: "console", message: formatted, data: { arguments: [err] } },
        { category: "http", message: formatted, data: { arguments: [err] } },
      ],
      extra: { op: "vote", params: PARAMS },
      contexts: { DrizzleQueryError: { query: "q", params: PARAMS } },
    };

    const out = scrubSentryEvent(event);

    expect(out).toBe(event);
    const json = JSON.stringify(out);
    for (const p of PARAMS) expect(json).not.toContain(p);
    expect(json).not.toContain("alice@example.com");
    expect(out.message).toBe(`DrizzleQueryError: Failed query: ${QUERY}`);
    expect(out.exception.values[0]!.value).toBe(`Failed query: ${QUERY}`);
    expect(out.exception.values[1]!.value).toBe("duplicate key");
    expect(out.breadcrumbs).toEqual([
      {
        category: "http",
        message: `DrizzleQueryError: Failed query: ${QUERY}`,
        data: {},
      },
    ]);
    expect(out.extra).toEqual({ op: "vote" });
    expect(out.contexts).toEqual({ DrizzleQueryError: { query: "q" } });
  });

  it("accepts an event without any of those fields", () => {
    expect(scrubSentryEvent({})).toEqual({});
  });
});
