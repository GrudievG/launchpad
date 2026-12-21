"use client";

import { useRouter } from "next/navigation";
import { Suspense, useEffect, useReducer, useRef, type FormEvent } from "react";
import { createPostAction } from "@/actions/posts";
import { Alert, Button, Field, Icon } from "@/components/primitives";
import { clearDraft, loadDraft, saveDraft } from "@/lib/draft";
import { signInHref } from "@/lib/return-to";
import { cleanText } from "@/lib/text";
import {
  composerReducer,
  draftOf,
  initialComposer,
  outcomeOf,
  type ComposerAction,
  type ComposerState,
  type FieldErrors,
} from "./composer-state";
import { useViewer, type ViewerState } from "./ViewerContext";

// Copy: UI spec "Composer states" and POST-EC-02 / OQ-84.
const TITLE_MIN = "Use at least 3 characters.";
const TITLE_MAX = "Shorten the title to 120 characters.";
const BODY_MAX = "Shorten the details to 5,000 characters.";
const NAME_MIN = "Enter a name.";
const NAME_MAX = "Shorten the name to 50 characters.";

type Props = { slug: string; orgName: string };

/** Sign-in that returns to this exact board view, ?sort and ?status included. */
const loginHref = () =>
  signInHref(window.location.pathname, window.location.search);

/**
 * Board composer (UI spec "Composer states" #1–#8, DESIGN.md §6): a
 * one-line input with "Continue" that expands in place. The draft lives in
 * localStorage per org (POST-AC-05); a signed-out submit keeps it and
 * returns here after sign-in to post it with the same idempotency key.
 * State transitions live in composer-state.ts.
 */
export function Composer(props: Props) {
  return (
    <Suspense fallback={<ComposerShell />}>
      <ComposerForm {...props} />
    </Suspense>
  );
}

/** The collapsed look while the viewer loads (not interactive yet). */
function ComposerShell() {
  return (
    <section className="bg-card rounded-xl border p-4 shadow-xs sm:p-5">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            as="input"
            label="Share an idea"
            name="title"
            value=""
            onChange={() => {}}
            placeholder="Your idea in one line"
            disabled
          />
        </div>
        <Button variant="inverse" disabled>
          Continue
        </Button>
      </div>
      <Hint />
    </section>
  );
}

function Hint() {
  return (
    <p className="text-muted-foreground mt-2 text-xs">
      Search the list below first — voting on an existing idea counts more than
      a duplicate.
    </p>
  );
}

function validate(s: ComposerState, viewer: ViewerState): FieldErrors {
  const t = cleanText(s.title).length;
  const n = cleanText(s.name).length;
  return {
    title: t < 3 ? TITLE_MIN : t > 120 ? TITLE_MAX : undefined,
    body: cleanText(s.body).length > 5000 ? BODY_MAX : undefined,
    displayName:
      viewer.signedIn && viewer.needsName
        ? n < 1
          ? NAME_MIN
          : n > 50
            ? NAME_MAX
            : undefined
        : undefined,
  };
}

function ComposerForm({ slug, orgName }: Props) {
  const viewer = useViewer();
  const router = useRouter();
  const titleRef = useRef<HTMLDivElement>(null);
  const [state, dispatch] = useReducer(composerReducer, initialComposer);
  const { title, body, name, expanded, phase, notice, serverErrors, touched } =
    state;

  const banned = viewer.signedIn && viewer.banned;
  const busy = phase !== "idle";
  const errors = validate(state, viewer);
  const valid = !errors.title && !errors.body && !errors.displayName;
  const hasContent = title !== "" || body !== "";

  /** Edits title/body and saves the resulting draft (POST-AC-05). */
  function edit(field: "title" | "body", value: string) {
    const action: ComposerAction = {
      type: "edit",
      field,
      value,
      newKey: crypto.randomUUID(),
    };
    const next = composerReducer(state, action);
    dispatch(action);
    if (next.title === "" && next.body === "") clearDraft(slug);
    else saveDraft(slug, draftOf(next));
  }

  async function submit(from: ComposerState, mode: "manual" | "auto") {
    const action: ComposerAction = {
      type: "submit",
      mode,
      newKey: crypto.randomUUID(),
    };
    const d = draftOf(composerReducer(from, action));
    dispatch(action);
    let r: Awaited<ReturnType<typeof createPostAction>> | null;
    try {
      r = await createPostAction({
        orgSlug: slug,
        title: d.title,
        body: d.body,
        idempotencyKey: d.idempotencyKey,
        ...(viewer.needsName ? { displayName: from.name } : {}),
      });
    } catch {
      r = null;
    }
    const outcome = outcomeOf(r);
    if (outcome.kind === "posted") {
      // POST-AC-05: posted, so the draft goes and the composer resets (a
      // kept-mounted route must not show "Posting…" or reuse the key);
      // the post page is next (published or "Awaiting approval", POST-EC-13).
      dispatch({ type: "posted" });
      clearDraft(slug);
      router.push(outcome.redirectTo);
      return;
    }
    if (outcome.kind === "sign-in") {
      // Signed out meanwhile: same path as a signed-out submit.
      dispatch({ type: "failed", notice: null, serverErrors: {} });
      saveDraft(slug, { ...d, submitRequested: true });
      router.push(loginHref());
      return;
    }
    dispatch({ type: "failed", ...outcome }); // states #5 / #6 / fields
  }

  // On mount: restore this board's draft; back from sign-in with a
  // requested submit → post it (state #8), or ask for a name first (state
  // #3, POST-EC-18), or show the ban (state #6) without a request. Runs
  // once; the key makes a repeat harmless.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = loadDraft(slug);
    if (!saved) return;
    const auto = saved.submitRequested && viewer.signedIn;
    const draft = { ...saved, submitRequested: false };
    if (auto) saveDraft(slug, draft);
    const restore: ComposerAction = { type: "restore", draft, expand: auto };
    dispatch(restore);
    if (!auto || viewer.needsName || viewer.banned) return;
    void submit(composerReducer(initialComposer, restore), "auto");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    dispatch({ type: "touch", field: "all" });
    if (!valid || busy || banned) return;
    if (!viewer.signedIn) {
      // POST-AC-05: keep the draft, sign in, come back to this board.
      saveDraft(slug, draftOf(state, true));
      router.push(loginHref());
      return;
    }
    void submit(state, "manual");
  }

  function expand() {
    dispatch({ type: "expand" });
    titleRef.current?.querySelector("input")?.focus();
  }

  const titleError =
    serverErrors.title ??
    (touched.title || cleanText(title).length > 120 ? errors.title : undefined);
  const bodyError = serverErrors.body ?? errors.body;
  const nameError =
    serverErrors.displayName ?? (touched.name ? errors.displayName : undefined);
  const showDraftSaved =
    hasContent && (!viewer.signedIn || notice?.tone === "warning");

  return (
    <section
      className={`bg-card ease-standard rounded-xl border p-4 transition-shadow duration-(--dur-slow) sm:p-5 ${expanded ? "shadow-md" : "shadow-xs"}`}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col">
        {phase === "auto" ? (
          <div className="mb-4">
            <Alert tone="info">
              Welcome back — posting your saved idea “{title}”…
            </Alert>
          </div>
        ) : notice ? (
          <div className="mb-4">
            <Alert tone={notice.tone}>{notice.message}</Alert>
          </div>
        ) : banned && expanded ? (
          <div className="mb-4">
            <Alert tone="error">
              You can&apos;t post on the {orgName} board. Your draft stays in
              this browser.
            </Alert>
          </div>
        ) : null}

        <div className="flex items-end">
          <div ref={titleRef} className="min-w-0 flex-1">
            <Field
              as="input"
              label={expanded ? "Title" : "Share an idea"}
              name="title"
              value={title}
              onChange={(v) => edit("title", v)}
              onFocus={() => dispatch({ type: "expand" })}
              onBlur={() =>
                title !== "" && dispatch({ type: "touch", field: "title" })
              }
              placeholder="Your idea in one line"
              autoComplete="off"
              readOnly={busy}
              max={expanded ? 120 : undefined}
              error={expanded ? titleError : undefined}
            />
          </div>
          <div
            inert={expanded}
            className={`ease-standard shrink-0 overflow-hidden transition-[max-width,opacity] duration-(--dur-slow) ${expanded ? "max-w-0 opacity-0" : "max-w-40 opacity-100"}`}
          >
            {/* The gap sits inside the collapsing slot, so it closes too. */}
            <div className="pl-2">
              <Button type="button" variant="inverse" onClick={expand}>
                Continue
              </Button>
            </div>
          </div>
        </div>
        {expanded ? null : <Hint />}

        {/* Expands with grid-template-rows 0fr → 1fr (DESIGN.md §6). */}
        <div
          inert={!expanded}
          className={`ease-standard grid transition-[grid-template-rows] duration-(--dur-slow) ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
        >
          <div className="-mx-1 min-h-0 overflow-hidden px-1">
            <div
              className={`ease-standard flex flex-col gap-4 pt-4 pb-1 transition-[opacity,translate] duration-(--dur-slow) ${expanded ? "translate-y-0 opacity-100 delay-(--dur-instant)" : "translate-y-1.5 opacity-0"}`}
            >
              <Field
                as="textarea"
                label="Details"
                name="body"
                value={body}
                onChange={(v) => edit("body", v)}
                readOnly={busy}
                max={5000}
                help="Markdown supported · optional"
                error={bodyError}
              />
              {viewer.signedIn && viewer.needsName ? (
                <div className="bg-subtle rounded-lg p-4">
                  <Field
                    as="input"
                    label="Your name on the board"
                    name="displayName"
                    value={name}
                    onChange={(v) =>
                      dispatch({
                        type: "edit",
                        field: "name",
                        value: v,
                        newKey: "",
                      })
                    }
                    onBlur={() => dispatch({ type: "touch", field: "name" })}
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
                <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs">
                  {showDraftSaved ? (
                    <>
                      <Icon name="check" size={14} />
                      Draft saved in this browser
                    </>
                  ) : null}
                </span>
                <div className="ml-auto flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => dispatch({ type: "collapse" })}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    loading={busy}
                    loadingLabel="Posting…"
                    disabled={!valid || banned}
                  >
                    {viewer.signedIn ? "Post idea" : "Sign in to post"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
