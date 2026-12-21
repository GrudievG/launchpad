import { describe, expect, it } from "vitest";
import {
  COMMENT_FAILURE,
  commentFormReducer,
  commentOutcomeOf,
  initialCommentForm,
  validateComment,
  type CommentFormAction,
  type CommentFormState,
} from "@/components/features/comment-form-state";

const run = (s: CommentFormState, ...actions: CommentFormAction[]) =>
  actions.reduce(commentFormReducer, s);

const type = (value: string, newKey: string) =>
  ({ type: "edit", field: "body", value, newKey }) as const;

describe("comment form state", () => {
  it("COMMENT-EC-08: one idempotency key per comment draft; the next comment gets a new one", () => {
    const sending = run(
      initialCommentForm,
      type("First", "key-1"),
      type("First comment", "ignored"),
      { type: "submit", newKey: "unused" },
    );
    expect(sending).toMatchObject({ key: "key-1", phase: "submitting" });
    // A retry of the same draft keeps the key.
    const retried = run(
      sending,
      { type: "failed", notice: null, serverErrors: {} },
      { type: "submit", newKey: "other" },
    );
    expect(retried.key).toBe("key-1");

    const after = commentFormReducer(sending, { type: "posted" });
    expect(after).toMatchObject({ body: "", key: "", phase: "idle" });
    expect(run(after, type("Second", "key-2")).key).toBe("key-2");
  });

  it("COMMENT-EC-08: after a failed submit, changing the text starts a new draft with a fresh key", () => {
    const failed = run(
      initialCommentForm,
      type("First", "key-1"),
      { type: "submit", newKey: "unused" },
      { type: "failed", notice: null, serverErrors: {} },
    );
    // Edited after the failure: a new draft, so a first submit that did
    // commit can't swallow the edit.
    const edited = run(failed, type("First, edited", "key-2"));
    expect(edited.key).toBe("key-2");
    // Further typing before the next submit keeps that key.
    expect(run(edited, type("First, edited!", "key-3")).key).toBe("key-2");
    // An unchanged retry keeps the key (exactly one comment).
    expect(run(failed, { type: "submit", newKey: "x" }).key).toBe("key-1");
    // Typing the same text back is still the submitted draft.
    expect(run(failed, type("First", "key-4")).key).toBe("key-1");
    // Ticking "official" after the failure is a new draft too.
    expect(
      run(failed, { type: "official", value: true, newKey: "key-5" }).key,
    ).toBe("key-5");
  });

  it("COMMENT-EC-07: a rate-limited comment keeps its text and shows the warning", () => {
    const outcome = commentOutcomeOf({
      ok: false,
      error: {
        code: "rate_limited",
        message: "You're commenting too fast. Try again in a few minutes.",
      },
    });
    expect(outcome).toEqual({
      kind: "failed",
      notice: {
        tone: "warning",
        message: "You're commenting too fast. Try again in a few minutes.",
      },
      serverErrors: {},
    });
    if (outcome.kind !== "failed") return;
    const s = run(
      initialCommentForm,
      type("Keep me", "k"),
      { type: "submit", newKey: "x" },
      { type: "failed", ...outcome },
    );
    expect(s).toMatchObject({ body: "Keep me", key: "k", phase: "idle" });
    expect(s.notice?.tone).toBe("warning");
  });

  it("COMMENT-AC-07: 1–2,000 characters after trim", () => {
    expect(validateComment("   ", "", false).body).toBe(
      "Write a comment first.",
    );
    expect(validateComment("a".repeat(2001), "", false).body).toBe(
      "Shorten the comment to 2,000 characters.",
    );
    expect(validateComment(" ok ", "", false).body).toBeUndefined();
  });

  it("COMMENT-AC-09: a user without a name must enter one (1–50 after trim)", () => {
    expect(validateComment("ok", " ", true).displayName).toBe("Enter a name.");
    expect(validateComment("ok", "a".repeat(51), true).displayName).toBe(
      "Shorten the name to 50 characters.",
    );
    expect(validateComment("ok", "Ann", true).displayName).toBeUndefined();
    expect(validateComment("ok", "", false).displayName).toBeUndefined();
  });

  it("COMMENT-EC-06: forbidden (banned) is an error notice; unknown failures get the generic copy; unauthorized signs in", () => {
    expect(
      commentOutcomeOf({
        ok: false,
        error: {
          code: "forbidden",
          message: "You can't comment on this board.",
        },
      }),
    ).toMatchObject({
      notice: { tone: "error", message: "You can't comment on this board." },
    });
    expect(commentOutcomeOf(null)).toMatchObject({
      notice: { tone: "error", message: COMMENT_FAILURE },
    });
    expect(
      commentOutcomeOf({
        ok: false,
        error: { code: "unauthorized", message: "" },
      }),
    ).toEqual({ kind: "sign-in" });
    expect(
      commentOutcomeOf({
        ok: false,
        error: {
          code: "invalid",
          message: "",
          fieldErrors: { body: "Write a comment first." },
        },
      }),
    ).toEqual({
      kind: "failed",
      notice: null,
      serverErrors: { body: "Write a comment first." },
    });
    expect(
      commentOutcomeOf({
        ok: true,
        data: { commentId: "c", state: "pending" },
      }),
    ).toEqual({ kind: "posted", state: "pending" });
  });

  it("COMMENT-AC-03: the official checkbox resets after posting", () => {
    const s = run(
      initialCommentForm,
      { type: "official", value: true, newKey: "k0" },
      type("Planned", "k"),
      { type: "submit", newKey: "x" },
      { type: "posted" },
    );
    expect(s.official).toBe(false);
  });
});
