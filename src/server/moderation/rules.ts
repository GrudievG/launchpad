// Rules layer of pre-publish moderation (MOD-AC-05, MOD-AC-06). Pure: the
// text is only matched against patterns, never interpreted (MOD-EC-10).

export type RuleReason = "blocklist" | "new_account_link";
export type RulesResult = { flagged: boolean; reasons: RuleReason[] };

const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;

// What counts as a link (MOD-AC-06). Bare words with a dot ("Next.js",
// "README.md", "ends.Then") are ordinary prose, so a bare domain counts only
// with a TLD from a short allowlist or when a /path follows it.
const LINK_TLDS = (
  "com net org io dev app co ai me xyz info biz ru de uk fr es it nl pl ua " +
  "ca au in br jp cn us eu ly gg tv sh so to"
).split(" ");
const LABEL = "[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?";
// A host starts and ends at a word edge, so "x.y.com" is matched from "x"
// and "example.community" is not "example.com".
const START = "(?<![\\p{L}\\p{N}_.-])";
const END = "(?![\\p{L}\\p{N}_-])";

const SCHEME_URL = /(?<![\p{L}\p{N}_])[a-z][a-z0-9+.-]*:\/\/\S+/iu;
const WWW_HOST = new RegExp(`${START}www\\.${LABEL}`, "iu");
// File extensions are not TLDs in the path form: "Next.js/React",
// "src/app.tsx/route" (lower or upper case, like KNOWN_TLD below).
const FILE_EXTENSIONS = (
  "js ts jsx tsx mjs cjs md mdx txt json css scss html htm py go rs rb " +
  "java kt swift php sh yml yaml toml lock xml csv sql vue svelte"
).split(" ");
const FILE_EXTENSION = [
  ...FILE_EXTENSIONS,
  ...FILE_EXTENSIONS.map((e) => e.toUpperCase()),
].join("|");
const DOMAIN_WITH_PATH = new RegExp(
  `${START}(?:${LABEL}\\.)+(?!(?:${FILE_EXTENSION})\\/)\\p{L}{2,}\\/\\S`,
  "u",
);
// The TLD is all lower or all upper case: "tried.So it" is a sentence with
// a missing space, "example.so" and "EXAMPLE.SO" are domains.
const KNOWN_TLD = [...LINK_TLDS, ...LINK_TLDS.map((t) => t.toUpperCase())].join(
  "|",
);
const ALLOWED_DOMAIN = new RegExp(
  `${START}(?:${LABEL}\\.)+(?:${KNOWN_TLD})${END}`,
  "u",
);

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Whole word: not preceded or followed by a letter, digit or underscore
// (Unicode-aware, so "Ärger," matches "ärger" and "spammer" doesn't match
// "spam").
function containsWord(text: string, word: string): boolean {
  const w = word.trim();
  if (w === "") return false;
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}_])${escapeRegExp(w)}(?![\\p{L}\\p{N}_])`,
    "iu",
  );
  return re.test(text);
}

export function hasLink(text: string): boolean {
  return (
    SCHEME_URL.test(text) ||
    WWW_HOST.test(text) ||
    DOMAIN_WITH_PATH.test(text) ||
    ALLOWED_DOMAIN.test(text)
  );
}

export function runRules(input: {
  text: string;
  blocklist: string[];
  userCreatedAt: Date;
  now: Date;
}): RulesResult {
  const reasons: RuleReason[] = [];
  if (input.blocklist.some((w) => containsWord(input.text, w)))
    reasons.push("blocklist");
  const isNew =
    input.now.getTime() - input.userCreatedAt.getTime() < NEW_ACCOUNT_MS;
  if (isNew && hasLink(input.text)) reasons.push("new_account_link");
  return { flagged: reasons.length > 0, reasons };
}
