"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useReducer, type FormEvent } from "react";
import { createCommentAction } from "@/actions/comments";
import {
  Alert,
  Button,
  ButtonLink,
  Checkbox,
  Field,
} from "@/components/primitives";
import {
  commentFormReducer,
  commentOutcomeOf,
  initialCommentForm,
  validateComment,
  type CommentFormAction,
} from "./comment-form-state";
import { signInHref } from "@/lib/return-to";
import { useViewer } from "./ViewerContext";

type Props = { slug: string; publicId: string };

const LABEL = "Add a comment";
const PLACEHOLDER = "Share your use case — Markdown supported";
const BANNED = "You can't comment on this board.";

/**
 * The comment form under a published, non-merged post (UI spec "Post page",
 * COMMENT spec "UI states"). The page leaves it out on held posts.
 */
export function CommentForm(props: Props) {
  return (
    <Suspense fallback={<FormShell />}>
      <ViewerCommentForm {...props} />
    </Suspense>
  );
}

/** The form's look while the viewer loads (not interactive yet). */
function FormShell() {
  return (
    <Field
      as="textarea"
      label={LABEL}
      name="body"
      value=""
      onChange={() => {}}
      placeholder={PLACEHOLDER}
      max={2000}
      disabled
    />
  );
}

function ViewerCommentForm({ slug, publicId }: Props) {
  const viewer = useViewer();
  const router = useRouter();
  const [state, dispatch] = useReducer(commentFormReducer, initialCommentForm);
  const { body, name, official, phase, notice, serverErrors, touched } = state;
  // Sign-in comes back to this page and query (AUTH-AC-06).
  const loginHref = signInHref(usePathname(), useSearchParams().toString());

  if (!viewer.signedIn)
    return (
      <div className="flex flex-col items-start gap-3">
        <h3 className="text-[13px] font-medium">{LABEL}</h3>
        <ButtonLink href={loginHref}>Sign in to comment</ButtonLink>
      </div>
    );

  const busy = phase === "submitting";
  const isMember = viewer.role !== null;
  const errors = validateComment(body, name, viewer.needsName);
  const valid = !errors.body && !errors.displayName;
  const bodyError =
    serverErrors.body ??
    (touched || body.length > 2000 ? errors.body : undefined);
  const nameError =
    serverErrors.displayName ?? (touched ? errors.displayName : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy || viewer.banned) {
      dispatch({ type: "failed", notice: null, serverErrors: {} });
      return;
    }
    const action: CommentFormAction = {
      type: "submit",
      newKey: crypto.randomUUID(),
    };
    const key = commentFormReducer(state, action).key;
    dispatch(action);
    let r: Awaited<ReturnType<typeof createCommentAction>> | null;
    try {
      r = await createCommentAction({
        orgSlug: slug,
        publicId,
        body,
        idempotencyKey: key,
        official: isMember && official,
        ...(viewer.needsName ? { displayName: name } : {}),
      });
    } catch {
      r = null;
    }
    const outcome = commentOutcomeOf(r);
    if (outcome.kind === "posted") {
      // The page re-renders with the comment (updateTag); a held one shows
      // to its author as "Awaiting approval" (COMMENT-EC-01).
      dispatch({ type: "posted" });
      return;
    }
    if (outcome.kind === "sign-in") {
      dispatch({ type: "failed", notice: null, serverErrors: {} });
      router.push(loginHref);
      return;
    }
    dispatch({ type: "failed", ...outcome }); // the text stays
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
      {notice ? (
        <Alert tone={notice.tone}>{notice.message}</Alert>
      ) : viewer.banned ? (
        <Alert tone="error">{BANNED}</Alert>
      ) : null}
      <Field
        as="textarea"
        label={LABEL}
        name="body"
        value={body}
        onChange={(v) =>
          dispatch({
            type: "edit",
            field: "body",
            value: v,
            newKey: crypto.randomUUID(),
          })
        }
        placeholder={PLACEHOLDER}
        readOnly={busy}
        disabled={viewer.banned}
        max={2000}
        error={bodyError}
      />
      {viewer.needsName ? (
        <div className="bg-subtle rounded-lg p-4">
          <Field
            as="input"
            label="Your name on the board"
            name="displayName"
            value={name}
            onChange={(v) =>
              dispatch({ type: "edit", field: "name", value: v, newKey: "" })
            }
            placeholder="e.g. Maya Chen"
            autoComplete="name"
            readOnly={busy}
            required
            help="Shown on your ideas and comments in every board — never your email."
            error={nameError}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {isMember ? (
          <Checkbox
            label="Post as official reply (pinned)"
            name="official"
            checked={official}
            disabled={busy}
            onCheckedChange={(v) =>
              dispatch({
                type: "official",
                value: v,
                newKey: crypto.randomUUID(),
              })
            }
          />
        ) : (
          <span />
        )}
        <Button
          type="submit"
          loading={busy}
          loadingLabel="Commenting…"
          disabled={viewer.banned}
        >
          Comment
        </Button>
      </div>
    </form>
  );
}
