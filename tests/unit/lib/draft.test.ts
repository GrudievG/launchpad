import { describe, expect, it } from "vitest";
import {
  clearDraft,
  draftKey,
  loadDraft,
  saveDraft,
  type Draft,
} from "@/lib/draft";

/** In-memory Storage (the unit project runs in node: no window). */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

const draft: Draft = {
  title: "Dark mode",
  body: "Please",
  idempotencyKey: "0193f1c2-7a3b-7c4d-8e5f-6a7b8c9d0e1f",
  submitRequested: false,
};

describe("draft storage", () => {
  it("POST-EC-05: drafts are keyed by org slug (a draft for acme is invisible to globex)", () => {
    const s = memoryStorage();
    saveDraft("acme", draft, s);
    expect(draftKey("acme")).toBe("launchpad:draft:acme");
    expect(s.getItem("launchpad:draft:acme")).not.toBeNull();
    expect(loadDraft("acme", s)).toEqual(draft);
    expect(loadDraft("globex", s)).toBeNull();
    clearDraft("acme", s);
    expect(loadDraft("acme", s)).toBeNull();
  });

  it("draft: corrupt JSON / wrong shape returns null and removes the key; saveDraft survives a throwing setItem", () => {
    const s = memoryStorage();
    s.setItem(draftKey("acme"), "{not json");
    expect(loadDraft("acme", s)).toBeNull();
    expect(s.getItem(draftKey("acme"))).toBeNull();

    for (const bad of [
      { title: "x", body: "y" },
      { ...draft, submitRequested: "yes" },
      { ...draft, title: 3 },
      null,
      [],
    ]) {
      s.setItem(draftKey("acme"), JSON.stringify(bad));
      expect(loadDraft("acme", s)).toBeNull();
      expect(s.getItem(draftKey("acme"))).toBeNull();
    }

    const throwing: Storage = {
      ...memoryStorage(),
      setItem: () => {
        throw new DOMException("quota", "QuotaExceededError");
      },
    };
    expect(() => saveDraft("acme", draft, throwing)).not.toThrow();
  });
});
