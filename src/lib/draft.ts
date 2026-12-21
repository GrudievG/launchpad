// Composer draft in localStorage (POST-AC-05, POST-EC-05/09/18, OQ-35).
// Keyed by org slug, so a draft for one board never shows on another.
// Every helper takes an optional Storage (tests pass a fake); storage that
// is missing or throws (private mode, quota, blocked) is treated as empty.

export type Draft = {
  title: string;
  body: string;
  /** One key per draft: a retry or the auto-submit never doubles a post (POST-EC-01). */
  idempotencyKey: string;
  /** Set by a signed-out submit; the board auto-submits after sign-in. */
  submitRequested: boolean;
};

export const draftKey = (slug: string): string => `launchpad:draft:${slug}`;

function defaultStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isDraft(v: unknown): v is Draft {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.title === "string" &&
    typeof d.body === "string" &&
    typeof d.idempotencyKey === "string" &&
    d.idempotencyKey !== "" &&
    typeof d.submitRequested === "boolean"
  );
}

/** The saved draft, or null. A corrupt or wrong-shaped entry is removed. */
export function loadDraft(
  slug: string,
  storage: Storage | null = defaultStorage(),
): Draft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(draftKey(slug));
    if (raw === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = undefined;
    }
    if (isDraft(parsed)) {
      const { title, body, idempotencyKey, submitRequested } = parsed;
      return { title, body, idempotencyKey, submitRequested };
    }
    storage.removeItem(draftKey(slug));
    return null;
  } catch {
    return null;
  }
}

/** Best effort: a full or blocked storage never breaks the composer. */
export function saveDraft(
  slug: string,
  draft: Draft,
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(draftKey(slug), JSON.stringify(draft));
  } catch {
    // Quota or blocked storage: the draft lives only in the form.
  }
}

export function clearDraft(
  slug: string,
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(draftKey(slug));
  } catch {
    // Nothing to clear.
  }
}
