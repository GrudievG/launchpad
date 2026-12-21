"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { deletePostAction, editPostAction } from "@/actions/posts";
import { Alert, Button, Field } from "@/components/primitives";
import { cleanText } from "@/lib/text";

// Copy: POST-EC-02 (server copy, checked here too).
const TITLE_MIN = "Use at least 3 characters.";
const TITLE_MAX = "Shorten the title to 120 characters.";
const BODY_MAX = "Shorten the details to 5,000 characters.";
const EDIT_FAILED = "Couldn't save your changes. Try again.";
const DELETE_FAILED = "Couldn't delete this idea. Try again.";

type Notice = { tone: "warning" | "error"; message: string };
type Failure = { code: string; message: string } | null;

const noticeOf = (e: Failure, fallback: string): Notice =>
  e?.code === "rate_limited"
    ? { tone: "warning", message: e.message }
    : { tone: "error", message: e?.message || fallback };

/**
 * The author's Edit / Delete under the post body (UI spec "Post page";
 * POST-AC-07/08/09). The page shows Edit only while the post is editable and
 * Delete only while the author is its sole voter and nobody else commented
 * (POST-EC-06/19); the server checks both again.
 */
export function PostAuthorActions({
  slug,
  publicId,
  title,
  body,
  canEdit,
  canDelete,
  children,
}: {
  slug: string;
  publicId: string;
  title: string;
  body: string;
  canEdit: boolean;
  canDelete: boolean;
  /** The title, meta and body as shown when not editing. */
  children: ReactNode;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "confirm-delete">("view");

  if (mode === "edit")
    return (
      <EditPostForm
        slug={slug}
        publicId={publicId}
        title={title}
        body={body}
        onDone={() => setMode("view")}
      />
    );

  return (
    <>
      {children}
      {mode === "confirm-delete" ? (
        <ConfirmDelete
          slug={slug}
          publicId={publicId}
          onCancel={() => setMode("view")}
        />
      ) : (
        <div className="flex gap-2">
          {canEdit ? (
            <Button variant="outline" onClick={() => setMode("edit")}>
              Edit
            </Button>
          ) : null}
          {canDelete ? (
            <Button
              variant="outline-destructive"
              onClick={() => setMode("confirm-delete")}
            >
              Delete
            </Button>
          ) : null}
        </div>
      )}
    </>
  );
}

function ConfirmDelete({
  slug,
  publicId,
  onCancel,
}: {
  slug: string;
  publicId: string;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    let r: Awaited<ReturnType<typeof deletePostAction>> | null = null;
    try {
      r = await deletePostAction({ orgSlug: slug, publicId });
    } catch {
      r = null;
    }
    if (r?.ok) {
      // POST-AC-09: the post is gone; back to the board.
      router.push(`/${slug}`);
      return;
    }
    setBusy(false);
    // e.g. POST-EC-19 "Only the team can remove this idea now."
    setError(noticeOf(r?.ok === false ? r.error : null, DELETE_FAILED).message);
  }

  return (
    <Alert tone="error" title="Delete this idea?">
      <div className="flex flex-col gap-3">
        <p>{error ?? "It disappears from the board. This can't be undone."}</p>
        <div className="flex gap-2">
          <Button
            variant="destructive"
            size="sm"
            loading={busy}
            loadingLabel="Deleting…"
            onClick={confirm}
          >
            Delete
          </Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </Alert>
  );
}

function EditPostForm({
  slug,
  publicId,
  title: initialTitle,
  body: initialBody,
  onDone,
}: {
  slug: string;
  publicId: string;
  title: string;
  body: string;
  onDone: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState(initialBody);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});

  const t = cleanText(title).length;
  const titleError =
    serverErrors.title ?? (t < 3 ? TITLE_MIN : t > 120 ? TITLE_MAX : undefined);
  const bodyError =
    serverErrors.body ?? (cleanText(body).length > 5000 ? BODY_MAX : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (titleError || bodyError || busy) return;
    setBusy(true);
    setNotice(null);
    setServerErrors({});
    let r: Awaited<ReturnType<typeof editPostAction>> | null = null;
    try {
      r = await editPostAction({ orgSlug: slug, publicId, title, body });
    } catch {
      r = null;
    }
    setBusy(false);
    // The page re-renders with the saved post (updateTag); a flagged edit
    // turns it into the "Awaiting approval" view (MOD-AC-01).
    if (r?.ok) return onDone();
    const failure = r?.ok === false ? r.error : null;
    if (failure?.code === "invalid" && failure.fieldErrors)
      setServerErrors(failure.fieldErrors);
    else setNotice(noticeOf(failure, EDIT_FAILED)); // text kept (POST-EC-08)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {notice ? <Alert tone={notice.tone}>{notice.message}</Alert> : null}
      <Field
        as="input"
        label="Title"
        name="title"
        value={title}
        onChange={setTitle}
        readOnly={busy}
        autoComplete="off"
        max={120}
        error={titleError}
      />
      <Field
        as="textarea"
        label="Details"
        name="body"
        value={body}
        onChange={setBody}
        readOnly={busy}
        max={5000}
        help="Markdown supported · optional"
        error={bodyError}
        rows={6}
      />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" type="button" disabled={busy} onClick={onDone}>
          Cancel
        </Button>
        <Button
          type="submit"
          loading={busy}
          loadingLabel="Saving…"
          disabled={Boolean(titleError || bodyError)}
        >
          Save changes
        </Button>
      </div>
    </form>
  );
}
