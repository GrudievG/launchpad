import {
  type Classifier,
  type ClassifierResult,
  ModerationUnavailableError,
} from "./types";

/**
 * Scripted classifier for local dev and tests (refused on Vercel, MOD-AC-09).
 * "[[fake:flag]]" → flagged; "[[fake:timeout]]" → unavailable in the request,
 * clean in the job; anything else → clean.
 */
export const fakeClassifier: Classifier = {
  async classify(text, { phase }): Promise<ClassifierResult> {
    if (text.includes("[[fake:timeout]]") && phase === "request")
      throw new ModerationUnavailableError("fake classifier timeout");
    if (text.includes("[[fake:flag]]"))
      return {
        flagged: true,
        categories: { harassment: true },
        scores: { harassment: 0.99 },
      };
    return { flagged: false, categories: {}, scores: {} };
  },
};
