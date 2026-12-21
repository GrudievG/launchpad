import { z } from "zod";

// Zero-width space, non-joiner, joiner, and the BOM / zero-width no-break
// space: invisible, so "​​​" must not pass as a 3-character title.
const INVISIBLE = /[​-‍﻿]/g;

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
