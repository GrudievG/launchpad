// Rules layer of pre-publish moderation (MOD-AC-05, MOD-AC-06). Pure: the
// text is only matched against patterns, never interpreted (MOD-EC-10).

export type RuleReason = "blocklist" | "new_account_link";
export type RulesResult = { flagged: boolean; reasons: RuleReason[] };

const NEW_ACCOUNT_MS = 24 * 60 * 60 * 1000;

// A scheme URL, a www. host, or a bare domain (labels + a 2+ letter TLD).
const LINK =
  /(?:\b[a-z][a-z0-9+.-]*:\/\/\S+)|(?:\bwww\.\S+)|(?:\b(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}\b)/iu;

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
  return LINK.test(text);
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
