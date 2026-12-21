// The moderation decision table (design §5.2, MOD-AC-10). Pure: no I/O and no
// user text (MOD-EC-10) — only the results of the rules and the classifier.
import type { RuleReason } from "./rules";

export type Mode = "auto" | "off";
export type Kind = "post" | "comment" | "profile" | "official";
export type Decision = "publish" | "hold" | "error";

export type LogRow = {
  provider: "rules" | "openai";
  decision: Decision;
  flagged: boolean;
  categories?: Record<string, boolean>;
  scores?: Record<string, number>;
  error?: string;
};

export type ClassifierVerdict = {
  flagged: boolean;
  categories?: Record<string, boolean>;
  scores?: Record<string, number>;
};

export type DecideInput = {
  mode: Mode;
  kind: Kind;
  /** null = rules not run (mode off, official replies). */
  rules: { flagged: boolean; reasons?: RuleReason[] } | null;
  /** null = not called; "error" = timeout or no usable answer. */
  classifier: ClassifierVerdict | "error" | null;
  /** Message stored on the `error` row. */
  error?: string;
};

export type DecideResult = {
  state: "published" | "pending";
  recheck: boolean;
  log: LogRow[];
};

/** Rules run for every kind except official replies, in mode auto only. */
export const needsRules = (i: { mode: Mode; kind: Kind }): boolean =>
  i.mode === "auto" && i.kind !== "official";

/** The classifier is called only once the rules passed (design §5.2). */
export const needsClassifier = (i: {
  mode: Mode;
  kind: Kind;
  rules: { flagged: boolean } | null;
}): boolean => needsRules(i) && i.rules !== null && !i.rules.flagged;

export function decide(input: DecideInput): DecideResult {
  const { mode, kind, rules, classifier } = input;

  // MOD-AC-04: published at once, nothing run, nothing logged.
  if (mode === "off") return { state: "published", recheck: false, log: [] };

  // COMMENT-AC-03 / OQ-38: official replies log one rules row and publish.
  if (kind === "official")
    return {
      state: "published",
      recheck: false,
      log: [{ provider: "rules", decision: "publish", flagged: false }],
    };

  if (!rules) throw new Error("decide: rules must run in mode auto");

  if (rules.flagged) {
    const categories: Record<string, boolean> = {};
    for (const r of rules.reasons ?? []) categories[r] = true;
    return {
      state: "pending",
      recheck: false,
      log: [{ provider: "rules", decision: "hold", flagged: true, categories }],
    };
  }

  const rulesRow: LogRow = {
    provider: "rules",
    decision: "publish",
    flagged: false,
  };
  if (classifier === null)
    throw new Error("decide: the classifier result is required");

  if (classifier === "error")
    return {
      state: "pending",
      recheck: true,
      log: [
        rulesRow,
        {
          provider: "openai",
          decision: "error",
          flagged: false,
          ...(input.error !== undefined ? { error: input.error } : {}),
        },
      ],
    };

  const openaiRow: LogRow = {
    provider: "openai",
    decision: classifier.flagged ? "hold" : "publish",
    flagged: classifier.flagged,
    categories: classifier.categories ?? {},
    scores: classifier.scores ?? {},
  };
  return {
    state: classifier.flagged ? "pending" : "published",
    recheck: false,
    log: [rulesRow, openaiRow],
  };
}
