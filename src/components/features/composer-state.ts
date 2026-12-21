// Composer state machine (UI spec "Composer states" #1–#8). Pure, so the
// transitions that matter (reset after a post, a fresh idempotency key per
// draft, error mapping) are unit-tested without a DOM.
import type { Draft } from "@/lib/draft";

export type Notice = { tone: "warning" | "error"; message: string };
export type FieldErrors = {
  title?: string;
  body?: string;
  displayName?: string;
};

export const GENERIC_FAILURE =
  "Couldn't post your idea. Your draft stays in this browser.";

export type ComposerState = {
  title: string;
  body: string;
  name: string;
  /** One idempotency key per draft (POST-EC-01); "" until the first edit. */
  key: string;
  expanded: boolean;
  /** "auto" = state #8 (posting the draft saved before sign-in). */
  phase: "idle" | "submitting" | "auto";
  notice: Notice | null;
  serverErrors: FieldErrors;
  touched: { title: boolean; name: boolean };
};

export const initialComposer: ComposerState = {
  title: "",
  body: "",
  name: "",
  key: "",
  expanded: false,
  phase: "idle",
  notice: null,
  serverErrors: {},
  touched: { title: false, name: false },
};

export type ComposerAction =
  /** `newKey` is used only when the draft has no key yet (reducers stay pure). */
  | {
      type: "edit";
      field: "title" | "body" | "name";
      value: string;
      newKey: string;
    }
  | { type: "expand" }
  | { type: "collapse" }
  | { type: "touch"; field: "title" | "name" | "all" }
  | { type: "restore"; draft: Draft; expand: boolean }
  | { type: "submit"; mode: "manual" | "auto"; newKey: string }
  | { type: "posted" }
  | { type: "failed"; notice: Notice | null; serverErrors: FieldErrors };

export function composerReducer(
  s: ComposerState,
  a: ComposerAction,
): ComposerState {
  switch (a.type) {
    case "edit": {
      const errors = { ...s.serverErrors };
      if (a.field === "name") {
        delete errors.displayName;
        return { ...s, name: a.value, serverErrors: errors };
      }
      delete errors[a.field];
      return {
        ...s,
        [a.field]: a.value,
        key: s.key || a.newKey,
        serverErrors: errors,
      };
    }
    case "expand":
      return { ...s, expanded: true };
    case "collapse":
      // Cancel keeps the draft (DESIGN.md §6).
      return { ...s, expanded: false };
    case "touch":
      return {
        ...s,
        touched:
          a.field === "all"
            ? { title: true, name: true }
            : { ...s.touched, [a.field]: true },
      };
    case "restore":
      return {
        ...s,
        title: a.draft.title,
        body: a.draft.body,
        key: a.draft.idempotencyKey,
        expanded: s.expanded || a.expand,
      };
    case "submit":
      return {
        ...s,
        key: s.key || a.newKey,
        phase: a.mode === "auto" ? "auto" : "submitting",
        notice: null,
        serverErrors: {},
      };
    case "posted":
      // The post exists: a fresh, collapsed composer with no key, so the
      // next idea is never deduped into this one (POST-EC-01). Next keeps
      // visited routes mounted, so Back must not show "Posting…".
      return { ...initialComposer, name: s.name };
    case "failed":
      return {
        ...s,
        phase: "idle",
        expanded: true,
        notice: a.notice,
        serverErrors: a.serverErrors,
        touched:
          Object.keys(a.serverErrors).length > 0
            ? { title: true, name: true }
            : s.touched,
      };
  }
}

/** The draft to save or submit from the current state. */
export function draftOf(s: ComposerState, submitRequested = false): Draft {
  return {
    title: s.title,
    body: s.body,
    idempotencyKey: s.key,
    submitRequested,
  };
}

type ActionError = {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
};

export type Outcome =
  | { kind: "posted"; redirectTo: string }
  | { kind: "sign-in" }
  | { kind: "failed"; notice: Notice | null; serverErrors: FieldErrors };

/**
 * Maps createPostAction's result (null = network error) to what the
 * composer does: rate limit → warning #5 (POST-EC-08), forbidden → error
 * #6 (POST-EC-07), invalid → field errors (+ any other field as a notice).
 */
export function outcomeOf(
  r:
    | { ok: true; data: { redirectTo: string } }
    | { ok: false; error: ActionError }
    | null,
): Outcome {
  if (r?.ok) return { kind: "posted", redirectTo: r.data.redirectTo };
  const failed = (notice: Notice | null, serverErrors: FieldErrors = {}) =>
    ({ kind: "failed", notice, serverErrors }) as const;
  if (!r) return failed({ tone: "error", message: GENERIC_FAILURE });
  const { code, message, fieldErrors = {} } = r.error;
  if (code === "unauthorized") return { kind: "sign-in" };
  if (code === "rate_limited") return failed({ tone: "warning", message });
  if (code === "forbidden") return failed({ tone: "error", message });
  if (code === "invalid") {
    const { title, body, displayName } = fieldErrors;
    const known: FieldErrors = {};
    if (title) known.title = title;
    if (body) known.body = body;
    if (displayName) known.displayName = displayName;
    const other = Object.entries(fieldErrors).find(
      ([k]) => !["title", "body", "displayName"].includes(k),
    );
    return failed(other ? { tone: "error", message: other[1] } : null, known);
  }
  return failed({ tone: "error", message: GENERIC_FAILURE });
}
