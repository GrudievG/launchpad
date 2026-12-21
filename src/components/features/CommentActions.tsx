"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { deleteCommentAction, editCommentAction } from "@/actions/comments";
import { Alert, Button, Field } from "@/components/primitives";
import { BODY_MAX, BODY_MIN } from "./comment-form-state";
import { cleanText } from "@/lib/text";

const EDIT_FAILED = "Couldn't save your comment. Try again.";
const DELETE_FAILED = "Couldn't delete your comment. Try again.";

type Notice = { tone: "warning" | "error"; message: string };
type Failure = { code: string; message: string } | null;

const noticeOf = (e: Failure, fallback: string): Notice =>
  e?.code === "rate_limited"
    ? { tone: "warning", message: e.message }
    : { tone: "error", message: e?.message || fallback };

const textButton =
  "text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-sm text-sm outline-none focus-visible:ring-2 disabled:opacity-50";

/**
 * A comment body with its Edit / Delete text buttons (UI spec "Post page"):
 * the author's own comment (COMMENT-AC-04/05), or any official reply for
 * members (COMMENT-AC-08). Edit swaps the body for a form in place.
 */
export function CommentActions({
  slug,
  commentId,
  body,
  children,
}: {
  slug: string;
  commentId: string;
  /** The raw Markdown, for the edit form. */
  body: string;
  /** The rendered body. */
  children: ReactNode;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function remove() {
    setBusy(true);
    setNotice(null);
    let r: Awaited<ReturnType<typeof deleteCommentAction>> | null = null;
    try {
      r = await deleteCommentAction({ orgSlug: slug, commentId });
    } catch {
      r = null;
    }
    setBusy(false);
    // Success: the page re-renders with "[deleted]" in place (updateTag).
    if (r?.ok) return setMode("view");
    setNotice(noticeOf(r?.ok === false ? r.error : null, DELETE_FAILED));
  }

  if (mode === "edit")
    return (
      <EditCommentForm
        slug={slug}
        commentId={commentId}
        body={body}
        onDone={() => setMode("view")}
      />
    );

  return (
    <div className="flex flex-col gap-2">
      {children}
      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}
      {mode === "confirm-delete" ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Delete this comment?</span>
          <Button
            variant="destructive"
            size="sm"
            loading={busy}
            loadingLabel="Deleting…"
            onClick={remove}
          >
            Delete
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => setMode("view")}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex gap-3">
          <button
            type="button"
            className={textButton}
            onClick={() => setMode("edit")}
          >
            Edit
          </button>
          <button
            type="button"
            className="text-destructive focus-visible:ring-ring rounded-sm text-sm outline-none hover:underline focus-visible:ring-2"
            onClick={() => {
              setNotice(null);
              setMode("confirm-delete");
            }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function EditCommentForm({
  slug,
  commentId,
  body: initial,
  onDone,
}: {
  slug: string;
  commentId: string;
  body: string;
  onDone: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [serverError, setServerError] = useState<string | undefined>();

  const n = cleanText(body).length;
  const error =
    serverError ?? (n < 1 ? BODY_MIN : n > 2000 ? BODY_MAX : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (error || busy) return;
    setBusy(true);
    setNotice(null);
    setServerError(undefined);
    let r: Awaited<ReturnType<typeof editCommentAction>> | null = null;
    try {
      r = await editCommentAction({ orgSlug: slug, commentId, body });
    } catch {
      r = null;
    }
    setBusy(false);
    if (r?.ok) return onDone();
    const failure = r?.ok === false ? r.error : null;
    if (failure?.code === "invalid" && failure.fieldErrors?.body)
      setServerError(failure.fieldErrors.body);
    // The text stays in the form (COMMENT-EC-07).
    else setNotice(noticeOf(failure, EDIT_FAILED));
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}
      <Field
        as="textarea"
        label="Edit comment"
        name="body"
        value={body}
        onChange={(v) => {
          setBody(v);
          setServerError(undefined);
        }}
        readOnly={busy}
        max={2000}
        error={error}
      />
      <div className="flex justify-end gap-2">
        <Button
          variant="ghost"
          size="sm"
          type="button"
          disabled={busy}
          onClick={onDone}
        >
          Cancel
        </Button>
        <Button
          size="sm"
          type="submit"
          loading={busy}
          loadingLabel="Saving…"
          disabled={Boolean(error)}
        >
          Save
        </Button>
      </div>
    </form>
  );
}
