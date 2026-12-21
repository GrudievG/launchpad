import { z } from "zod";
import { text } from "@/lib/text";
import { ValidationError } from "@/server/errors";

// POST-EC-02 (OQ-32): title 3–120, body optional up to 5,000, after cleanText.
export const postTitle = text(3, 120, {
  min: "Use at least 3 characters.",
  max: "Shorten the title to 120 characters.",
});
export const postBody = text(0, 5000, {
  max: "Shorten the details to 5,000 characters.",
});

export const postContent = z.object({ title: postTitle, body: postBody });

/** Parses with `schema`; maps zod issues to a ValidationError by field. */
export function parseOrThrow<S extends z.ZodType>(
  schema: S,
  input: unknown,
): z.output<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.join(".") || "_";
    fieldErrors[key] ??= issue.message;
  }
  throw new ValidationError(fieldErrors);
}
