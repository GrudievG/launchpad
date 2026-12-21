import { z } from "zod";

// Zero-width space, non-joiner, joiner (U+200B–U+200D), word joiner
// (U+2060), soft hyphen (U+00AD) and the BOM / zero-width no-break space
// (U+FEFF): invisible, so "\u200B\u200B\u200B" must not pass as a
// 3-character title.
const INVISIBLE = /[\u200B-\u200D\u2060\u00AD\uFEFF]/g;

/** Strips zero-width characters, then trims. */
export function cleanText(s: string): string {
  return s.replace(INVISIBLE, "").trim();
}

/**
 * Zod string schema whose output is `cleanText(input)`, with the length
 * limits checked on the cleaned value.
 */
export function text(
  min: number,
  max: number,
  messages: { min?: string; max?: string },
) {
  return z
    .string()
    .transform(cleanText)
    .pipe(
      z
        .string()
        .min(min, messages.min ? { message: messages.min } : undefined)
        .max(max, messages.max ? { message: messages.max } : undefined),
    );
}
