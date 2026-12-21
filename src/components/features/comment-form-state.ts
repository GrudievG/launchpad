// Comment form state (COMMENT spec "UI states"). Pure, so the transitions
// that matter (one idempotency key per draft, reset after posting, text kept
// on a rate limit) are unit-tested without a DOM.
import { cleanText } from "@/lib/text";

export type Notice = { tone: "warning" | "error"; message: string };
export type CommentFieldErrors = { body?: string; displayName?: string };

// Server copy (comments/access.ts, profiles/set-name.ts), checked here too:
// the action's displayName error isn't merged into its zod field errors.
export const BODY_MIN = "Write a comment first.";
export const BODY_MAX = "Shorten the comment to 2,000 characters.";
export const NAME_MIN = "Enter a name.";
export const NAME_MAX = "Shorten the name to 50 characters.";
export const COMMENT_FAILURE = "Couldn't post your comment. Try again.";

export type CommentFormState = {
  body: string;
  name: string;
  official: boolean;
  /** One idempotency key per comment draft (COMMENT-EC-08); "" until typed. */
  key: string;
  phase: "idle" | "submitting";
  notice: Notice | null;
  serverErrors: CommentFieldErrors;
  touched: boolean;
  /**
   * What was last sent with `key` (null = the key was never sent). Changing
   * the text after that starts a new draft with a new key: if the earlier
   * request did commit, its key would otherwise swallow the edit.
   */
  sent: { body: string; official: boolean } | null;
};

export const initialCommentForm: CommentFormState = {
  body: "",
  name: "",
  official: false,
  key: "",
  phase: "idle",
  notice: null,
  serverErrors: {},
  touched: false,
  sent: null,
};

/** The key for the draft `next`: a fresh one once it differs from `sent`. */
function keyFor(
  s: CommentFormState,
  next: { body: string; official: boolean },
  newKey: string,
): Pick<CommentFormState, "key" | "sent"> {
  const changed =
    s.sent !== null &&
    (s.sent.body !== next.body || s.sent.official !== next.official);
  if (changed) return { key: newKey, sent: null };
  return { key: s.key || newKey, sent: s.sent };
}

export type CommentFormAction =
  /** `newKey` is used only when the draft has no key yet. */
  | { type: "edit"; field: "body" | "name"; value: string; newKey: string }
  | { type: "official"; value: boolean; newKey: string }
  | { type: "submit"; newKey: string }
  | { type: "posted" }
  | {
      type: "failed";
      notice: Notice | null;
      serverErrors: CommentFieldErrors;
    };

export function commentFormReducer(
  s: CommentFormState,
  a: CommentFormAction,
): CommentFormState {
  switch (a.type) {
    case "edit": {
      const errors = { ...s.serverErrors };
      if (a.field === "name") {
        delete errors.displayName;
        return { ...s, name: a.value, serverErrors: errors };
      }
      delete errors.body;
      return {
        ...s,
        body: a.value,
        ...keyFor(s, { body: a.value, official: s.official }, a.newKey),
        serverErrors: errors,
      };
    }
    case "official":
      // Same rule as the text; the key may still be "" (nothing typed yet).
      return {
        ...s,
        official: a.value,
        ...(s.sent
          ? keyFor(s, { body: s.body, official: a.value }, a.newKey)
          : {}),
      };
    case "submit":
      return {
        ...s,
        key: s.key || a.newKey,
        sent: { body: s.body, official: s.official },
        phase: "submitting",
        notice: null,
        serverErrors: {},
        touched: true,
      };
    case "posted":
      // A fresh form with no key, so the next comment is never deduped into
      // this one; Next keeps the route mounted, so nothing stale remains.
      return { ...initialCommentForm, name: s.name };
    case "failed":
      // The text and its key stay (COMMENT-EC-07: rate limit keeps the text).
      return {
        ...s,
        phase: "idle",
        notice: a.notice,
        serverErrors: a.serverErrors,
        touched: true,
      };
  }
}

/** Client-side checks: body 1–2,000 and, when asked, a name 1–50. */
export function validateComment(
  body: string,
  name: string,
  needsName: boolean,
): CommentFieldErrors {
  const b = cleanText(body).length;
  const n = cleanText(name).length;
  return {
    body: b < 1 ? BODY_MIN : b > 2000 ? BODY_MAX : undefined,
    displayName: needsName
      ? n < 1
        ? NAME_MIN
        : n > 50
          ? NAME_MAX
          : undefined
      : undefined,
  };
}

type ActionError = {
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
};

export type CommentOutcome =
  | { kind: "posted"; state: string }
  | { kind: "sign-in" }
  | { kind: "failed"; notice: Notice | null; serverErrors: CommentFieldErrors };

/**
 * Maps createCommentAction's result (null = network error): rate limit →
 * warning, text kept (COMMENT-EC-07); forbidden (banned, closed thread) →
 * error; invalid → field errors (any other field as a notice).
 */
export function commentOutcomeOf(
  r:
    | { ok: true; data: { commentId: string; state: string } }
    | { ok: false; error: ActionError }
    | null,
): CommentOutcome {
  if (r?.ok) return { kind: "posted", state: r.data.state };
  const failed = (notice: Notice | null, serverErrors = {}) =>
    ({ kind: "failed", notice, serverErrors }) as const;
  if (!r) return failed({ tone: "error", message: COMMENT_FAILURE });
  const { code, message, fieldErrors = {} } = r.error;
  if (code === "unauthorized") return { kind: "sign-in" };
  if (code === "rate_limited") return failed({ tone: "warning", message });
  if (code === "forbidden" || code === "not_found")
    return failed({ tone: "error", message: message || COMMENT_FAILURE });
  if (code === "invalid") {
    const { body, displayName } = fieldErrors;
    const known: CommentFieldErrors = {};
    if (body) known.body = body;
    if (displayName) known.displayName = displayName;
    const other = Object.entries(fieldErrors).find(
      ([k]) => k !== "body" && k !== "displayName",
    );
    return failed(other ? { tone: "error", message: other[1] } : null, known);
  }
  return failed({ tone: "error", message: COMMENT_FAILURE });
}
