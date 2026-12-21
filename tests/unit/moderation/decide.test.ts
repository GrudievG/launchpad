import { describe, expect, it } from "vitest";
import {
  decide,
  needsClassifier,
  type DecideInput,
} from "@/server/moderation/decide";

const clean = { flagged: false, categories: {}, scores: {} };
const flagged = {
  flagged: true,
  categories: { harassment: true },
  scores: { harassment: 0.99 },
};
const pass = { flagged: false, reasons: [] };
const hold = { flagged: true, reasons: ["blocklist" as const] };

type Row = [
  string,
  DecideInput,
  ReturnType<typeof decide>["state"],
  boolean,
  ReturnType<typeof decide>["log"],
];

// Design §5.2, one case per row; `kind: "profile"` repeats the content rows.
const table: Row[] = [
  [
    "off · post → published, nothing logged",
    { mode: "off", kind: "post", rules: null, classifier: null },
    "published",
    false,
    [],
  ],
  [
    "off · official → published, nothing logged",
    { mode: "off", kind: "official", rules: null, classifier: null },
    "published",
    false,
    [],
  ],
  [
    "off · profile → published, nothing logged",
    { mode: "off", kind: "profile", rules: null, classifier: null },
    "published",
    false,
    [],
  ],
  [
    "auto · official → published, one rules row (publish)",
    { mode: "auto", kind: "official", rules: null, classifier: null },
    "published",
    false,
    [{ provider: "rules", decision: "publish", flagged: false }],
  ],
  ...(["post", "comment", "profile"] as const).flatMap((kind): Row[] => [
    [
      `auto · ${kind} · rules flag → pending, rules row (hold), no classifier`,
      { mode: "auto", kind, rules: hold, classifier: null },
      "pending",
      false,
      [
        {
          provider: "rules",
          decision: "hold",
          flagged: true,
          categories: { blocklist: true },
        },
      ],
    ],
    [
      `auto · ${kind} · rules pass · clean → published, rules + openai (publish)`,
      { mode: "auto", kind, rules: pass, classifier: clean },
      "published",
      false,
      [
        { provider: "rules", decision: "publish", flagged: false },
        {
          provider: "openai",
          decision: "publish",
          flagged: false,
          categories: {},
          scores: {},
        },
      ],
    ],
    [
      `auto · ${kind} · rules pass · flagged → pending, rules + openai (hold)`,
      { mode: "auto", kind, rules: pass, classifier: flagged },
      "pending",
      false,
      [
        { provider: "rules", decision: "publish", flagged: false },
        {
          provider: "openai",
          decision: "hold",
          flagged: true,
          categories: flagged.categories,
          scores: flagged.scores,
        },
      ],
    ],
    [
      `auto · ${kind} · rules pass · timeout/error → pending + re-check, rules + openai (error)`,
      {
        mode: "auto",
        kind,
        rules: pass,
        classifier: "error",
        error: "timeout",
      },
      "pending",
      true,
      [
        { provider: "rules", decision: "publish", flagged: false },
        {
          provider: "openai",
          decision: "error",
          flagged: false,
          error: "timeout",
        },
      ],
    ],
  ]),
];

describe("decide (design §5.2)", () => {
  it.each(table)(
    "MOD-AC-10: decide %s",
    (_name, input, state, recheck, log) => {
      expect(decide(input)).toEqual({ state, recheck, log });
    },
  );

  it("MOD-AC-10: decide without a classifier result when one is needed is a bug", () => {
    expect(() =>
      decide({ mode: "auto", kind: "post", rules: pass, classifier: null }),
    ).toThrow();
  });

  it("MOD-AC-10: needsClassifier only for auto content whose rules passed", () => {
    expect(needsClassifier({ mode: "auto", kind: "post", rules: pass })).toBe(
      true,
    );
    expect(
      needsClassifier({ mode: "auto", kind: "profile", rules: pass }),
    ).toBe(true);
    expect(needsClassifier({ mode: "auto", kind: "post", rules: hold })).toBe(
      false,
    );
    expect(
      needsClassifier({ mode: "auto", kind: "official", rules: null }),
    ).toBe(false);
    expect(needsClassifier({ mode: "off", kind: "post", rules: null })).toBe(
      false,
    );
  });

  it("MOD-AC-04: mode off → published, no rules, no classifier, no log", () => {
    for (const kind of ["post", "comment", "official", "profile"] as const) {
      expect(needsClassifier({ mode: "off", kind, rules: null })).toBe(false);
      expect(
        decide({ mode: "off", kind, rules: null, classifier: null }),
      ).toEqual({ state: "published", recheck: false, log: [] });
    }
  });
});
