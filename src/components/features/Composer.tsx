"use client";

import { useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { createPostAction } from "@/actions/posts";
import { Alert, Button, Field, Icon } from "@/components/primitives";
import { clearDraft, loadDraft, saveDraft, type Draft } from "@/lib/draft";
import { cleanText } from "@/lib/text";
import { useViewer, type ViewerState } from "./ViewerContext";

// Copy: UI spec "Composer states" and POST-EC-02 / OQ-84.
const TITLE_MIN = "Use at least 3 characters.";
const TITLE_MAX = "Shorten the title to 120 characters.";
const BODY_MAX = "Shorten the details to 5,000 characters.";
const NAME_MIN = "Enter a name.";
const NAME_MAX = "Shorten the name to 50 characters.";
const GENERIC = "Couldn't post your idea. Your draft stays in this browser.";

type Notice = { tone: "warning" | "error"; message: string };
type FieldErrors = { title?: string; body?: string; displayName?: string };
type Props = { slug: string; orgName: string };

/**
 * Board composer (UI spec "Composer states" #1–#8, DESIGN.md §6): a
 * one-line input with "Continue" that expands in place. The draft lives in
 * localStorage per org (POST-AC-05); a signed-out submit keeps it and
 * returns here after sign-in to post it with the same idempotency key.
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

function validate(
  title: string,
  body: string,
  name: string,
  viewer: ViewerState,
): FieldErrors {
  const t = cleanText(title).length;
  const n = cleanText(name).length;
  return {
    title: t < 3 ? TITLE_MIN : t > 120 ? TITLE_MAX : undefined,
    body: cleanText(body).length > 5000 ? BODY_MAX : undefined,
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

  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [name, setName] = useState("");
  // One idempotency key per draft (POST-EC-01), made on the first save.
  const keyRef = useRef("");
  const [touched, setTouched] = useState({ title: false, name: false });
  // "auto" = state #8 (posting the draft saved before sign-in).
  const [phase, setPhase] = useState<"idle" | "submitting" | "auto">("idle");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [autoTitle, setAutoTitle] = useState("");

  const banned = viewer.signedIn && viewer.banned;
  const busy = phase !== "idle";
  const errors = validate(title, body, name, viewer);
  const valid = !errors.title && !errors.body && !errors.displayName;
  const hasContent = title !== "" || body !== "";

  const draft = (over: Partial<Draft> = {}): Draft => {
    keyRef.current ||= crypto.randomUUID();
    return {
      title,
      body,
      idempotencyKey: keyRef.current,
      submitRequested: false,
      ...over,
    };
  };

  function persist(next: { title: string; body: string }) {
    if (next.title === "" && next.body === "") {
      clearDraft(slug);
      return;
    }
    saveDraft(slug, draft(next));
  }

  async function submit(d: Draft, mode: "manual" | "auto") {
    setPhase(mode === "auto" ? "auto" : "submitting");
    setNotice(null);
    setServerErrors({});
    let r: Awaited<ReturnType<typeof createPostAction>> | null;
    try {
      r = await createPostAction({
        orgSlug: slug,
        title: d.title,
        body: d.body,
        idempotencyKey: d.idempotencyKey,
        ...(viewer.needsName ? { displayName: name } : {}),
      });
    } catch {
      r = null;
    }
    if (r?.ok) {
      // POST-AC-05: posted, so the draft goes; the post page is next
      // (published or "Awaiting approval", POST-EC-13).
      clearDraft(slug);
      router.push(r.data.redirectTo);
      return;
    }
    setPhase("idle");
    setExpanded(true);
    if (!r) return setNotice({ tone: "error", message: GENERIC });
    const { code, message, fieldErrors = {} } = r.error;
    if (code === "unauthorized") {
      // Signed out meanwhile: same path as a signed-out submit.
      saveDraft(slug, { ...d, submitRequested: true });
      router.push(`/login?returnTo=/${slug}`);
      return;
    }
    if (code === "rate_limited") return setNotice({ tone: "warning", message }); // state #5
    if (code === "forbidden") return setNotice({ tone: "error", message }); // #6
    if (code === "invalid") {
      const { title: t, body: b, displayName } = fieldErrors;
      setServerErrors({ title: t, body: b, displayName });
      setTouched({ title: true, name: true });
      const other = Object.entries(fieldErrors).find(
        ([k]) => !["title", "body", "displayName"].includes(k),
      );
      if (other) setNotice({ tone: "error", message: other[1] });
      return;
    }
    setNotice({ tone: "error", message: GENERIC });
  }

  // On mount: restore this board's draft; back from sign-in with a
  // requested submit → post it (state #8), or ask for a name first
  // (state #3, POST-EC-18). Runs once; the key makes a repeat harmless.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = loadDraft(slug);
    if (!saved) return;
    /* eslint-disable react-hooks/set-state-in-effect -- one-time restore from localStorage, unavailable during SSR */
    setTitle(saved.title);
    setBody(saved.body);
    keyRef.current = saved.idempotencyKey;
    if (!saved.submitRequested || !viewer.signedIn) return;
    const d = { ...saved, submitRequested: false };
    saveDraft(slug, d);
    setExpanded(true);
    if (viewer.needsName) return;
    setAutoTitle(saved.title);
    void submit(d, "auto");
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTouched({ title: true, name: true });
    if (!valid || busy || banned) return;
    if (!viewer.signedIn) {
      // POST-AC-05: keep the draft, sign in, come back to this board.
      saveDraft(slug, draft({ submitRequested: true }));
      router.push(`/login?returnTo=/${slug}`);
      return;
    }
    void submit(draft(), "manual");
  }

  function expand() {
    setExpanded(true);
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
              Welcome back — posting your saved idea “{autoTitle}”…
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
              onChange={(v) => {
                setTitle(v);
                setServerErrors((s) => ({ ...s, title: undefined }));
                persist({ title: v, body });
              }}
              onFocus={() => setExpanded(true)}
              onBlur={() =>
                title !== "" && setTouched((t) => ({ ...t, title: true }))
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
                onChange={(v) => {
                  setBody(v);
                  setServerErrors((s) => ({ ...s, body: undefined }));
                  persist({ title, body: v });
                }}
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
                    onChange={(v) => {
                      setName(v);
                      setServerErrors((s) => ({
                        ...s,
                        displayName: undefined,
                      }));
                    }}
                    onBlur={() => setTouched((t) => ({ ...t, name: true }))}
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
                    onClick={() => setExpanded(false)}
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
