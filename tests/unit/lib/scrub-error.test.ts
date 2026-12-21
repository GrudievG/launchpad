import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { scrubErrorText, scrubSentryEvent } from "@/lib/scrub-error";

const PARAMS = ["Secret title", "Alice Example", "alice@example.com"];
const QUERY = 'insert into "posts" ("title", "body") values ($1, $2)';

function queryError() {
  return new DrizzleQueryError(
    QUERY,
    PARAMS,
    new Error("duplicate key value violates unique constraint"),
  );
}

function expectNoParams(text: string | undefined) {
  for (const p of PARAMS) expect(text ?? "").not.toContain(p);
  expect(text ?? "").not.toContain("params:");
}

describe("scrubErrorText", () => {
  it("cuts a DrizzleQueryError message from \\nparams: onward", () => {
    const scrubbed = scrubErrorText(queryError().message);
    expect(scrubbed).toBe(`Failed query: ${QUERY}`);
    expectNoParams(scrubbed);
  });

  it("keeps the frames of a stack and drops only the params", () => {
    const scrubbed = scrubErrorText(queryError().stack!);
    expectNoParams(scrubbed);
    expect(scrubbed).toContain(`Failed query: ${QUERY}`);
    expect(scrubbed).toMatch(/\n\s+at /);
  });

  it("drops params that span several lines (a body with newlines)", () => {
    const msg =
      "Failed query: x\nparams: line one\nline two\n    at f (a.ts:1:1)";
    expect(scrubErrorText(msg)).toBe("Failed query: x\n    at f (a.ts:1:1)");
  });

  it("leaves other messages unchanged", () => {
    expect(scrubErrorText("boom")).toBe("boom");
    expect(scrubErrorText("")).toBe("");
  });
});

describe("scrubSentryEvent (beforeSend)", () => {
  it("removes params from exception values, message, breadcrumbs, extra and contexts", () => {
    const message = queryError().message;
    const event = {
      message,
      exception: {
        values: [
          { type: "Error", value: message },
          { type: "Error", value: "duplicate key" },
        ],
      },
      breadcrumbs: [{ category: "console", message }],
      extra: { op: "vote", params: PARAMS },
      contexts: { DrizzleQueryError: { query: "q", params: PARAMS } },
    };

    const out = scrubSentryEvent(event);

    expect(out).toBe(event);
    const json = JSON.stringify(out);
    for (const p of PARAMS) expect(json).not.toContain(p);
    expect(out.message).toBe(`Failed query: ${QUERY}`);
    expect(out.exception.values[0]!.value).toBe(`Failed query: ${QUERY}`);
    expect(out.exception.values[1]!.value).toBe("duplicate key");
    expect(out.breadcrumbs[0]!.message).toBe(`Failed query: ${QUERY}`);
    expect(out.extra).toEqual({ op: "vote" });
    expect(out.contexts).toEqual({ DrizzleQueryError: { query: "q" } });
  });

  it("accepts an event without any of those fields", () => {
    expect(scrubSentryEvent({})).toEqual({});
  });
});
