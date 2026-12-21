import { describe, expect, it } from "vitest";
import {
  GENERIC_FAILURE,
  composerReducer,
  draftOf,
  initialComposer,
  outcomeOf,
  type ComposerAction,
  type ComposerState,
} from "@/components/features/composer-state";

const run = (s: ComposerState, ...actions: ComposerAction[]) =>
  actions.reduce(composerReducer, s);

const type = (field: "title" | "body", value: string, newKey: string) =>
  ({ type: "edit", field, value, newKey }) as const;

describe("composer state", () => {
  it("POST-EC-01: after a successful post the composer resets and the next idea gets a new idempotency key", () => {
    const posting = run(
      initialComposer,
      { type: "expand" },
      type("title", "Dark mode", "key-1"),
      type("body", "Please", "key-ignored"),
      { type: "submit", mode: "manual", newKey: "key-unused" },
    );
    expect(posting.key).toBe("key-1");
    expect(posting.phase).toBe("submitting");

    const after = composerReducer(posting, { type: "posted" });
    expect(after).toMatchObject({
      title: "",
      body: "",
      key: "",
      phase: "idle",
      expanded: false,
      notice: null,
    });

    const next = run(after, type("title", "Export to CSV", "key-2"));
    expect(draftOf(next).idempotencyKey).toBe("key-2");
  });

  it("POST-EC-01: one key per draft: retries and edits keep it until the post succeeds", () => {
    const s = run(
      initialComposer,
      type("title", "Dark", "key-1"),
      type("title", "Dark mode", "key-x"),
      { type: "submit", mode: "manual", newKey: "key-y" },
      {
        type: "failed",
        notice: { tone: "error", message: GENERIC_FAILURE },
        serverErrors: {},
      },
      { type: "submit", mode: "manual", newKey: "key-z" },
    );
    expect(s.key).toBe("key-1");
  });

  it("POST-AC-05: a restored draft keeps its key and the auto-submit shows state #8", () => {
    const s = run(
      initialComposer,
      {
        type: "restore",
        draft: {
          title: "Saved",
          body: "",
          idempotencyKey: "saved-key",
          submitRequested: false,
        },
        expand: true,
      },
      { type: "submit", mode: "auto", newKey: "other" },
    );
    expect(s).toMatchObject({
      title: "Saved",
      key: "saved-key",
      phase: "auto",
      expanded: true,
    });
  });

  it("POST-EC-08: a rate limit keeps the draft and shows a warning (state #5)", () => {
    const o = outcomeOf({
      ok: false,
      error: { code: "rate_limited", message: "You're posting too fast." },
    });
    expect(o).toEqual({
      kind: "failed",
      notice: { tone: "warning", message: "You're posting too fast." },
      serverErrors: {},
    });
    const s = run(
      initialComposer,
      type("title", "Dark mode", "k"),
      { type: "submit", mode: "auto", newKey: "n" },
      o.kind === "failed" ? { type: "failed", ...o } : { type: "posted" },
    );
    expect(s).toMatchObject({ title: "Dark mode", key: "k", phase: "idle" });
  });

  it("POST-EC-07: a banned poster gets the server's error (state #6)", () => {
    const message =
      "You can't post on the Acme board. Your draft stays in this browser.";
    expect(
      outcomeOf({ ok: false, error: { code: "forbidden", message } }),
    ).toEqual({
      kind: "failed",
      notice: { tone: "error", message },
      serverErrors: {},
    });
  });

  it("POST-AC-12: server field errors (incl. displayName) go to their fields", () => {
    expect(
      outcomeOf({
        ok: false,
        error: {
          code: "invalid",
          message: "Invalid input",
          fieldErrors: { displayName: "Enter a name.", other: "Nope" },
        },
      }),
    ).toEqual({
      kind: "failed",
      notice: { tone: "error", message: "Nope" },
      serverErrors: { displayName: "Enter a name." },
    });
  });

  it("POST-AC-05: a network error or an expired session keep the draft", () => {
    expect(outcomeOf(null)).toEqual({
      kind: "failed",
      notice: { tone: "error", message: GENERIC_FAILURE },
      serverErrors: {},
    });
    expect(
      outcomeOf({
        ok: false,
        error: { code: "unauthorized", message: "Not signed in" },
      }),
    ).toEqual({ kind: "sign-in" });
    expect(
      outcomeOf({ ok: true, data: { redirectTo: "/acme/p/abc" } }),
    ).toEqual({ kind: "posted", redirectTo: "/acme/p/abc" });
  });
});
