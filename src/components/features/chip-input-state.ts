// Pure add/remove/normalise logic for ChipInput, unit-tested without a DOM.
// Mirrors the server's blocklist rules (trimmed, lowercased, unique; the
// server stays the authority). Uses the same cleanText as the server.

import { cleanText } from "@/lib/text";

export type ChipLimits = { maxItems: number; maxLength: number };
export type AddResult = { values: string[]; error?: string };

export function addChip(
  values: string[],
  raw: string,
  { maxItems, maxLength }: ChipLimits,
): AddResult {
  const word = cleanText(raw).toLowerCase();
  if (word === "" || values.includes(word)) return { values };
  if (word.length > maxLength)
    return {
      values,
      error: `Blocked words can be up to ${maxLength} characters.`,
    };
  if (values.length >= maxItems)
    return { values, error: `Block up to ${maxItems} words.` };
  return { values: [...values, word] };
}

export function removeChip(values: string[], word: string): string[] {
  return values.filter((v) => v !== word);
}
