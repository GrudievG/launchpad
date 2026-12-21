import { z } from "zod";
import { type Classifier, ModerationUnavailableError } from "./types";

const ENDPOINT = "https://api.openai.com/v1/moderations";
const MODEL = "omni-moderation-latest";

const responseSchema = z.object({
  results: z
    .array(
      z.object({
        flagged: z.boolean(),
        categories: z.record(z.string(), z.boolean().nullable()),
        category_scores: z.record(z.string(), z.number()),
      }),
    )
    .min(1),
});

/** OpenAI Moderations over plain fetch (one endpoint, no SDK). */
export function openAIClassifier(apiKey: string): Classifier {
  return {
    async classify(text, { timeoutMs }) {
      let body: unknown;
      try {
        const res = await fetch(ENDPOINT, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ model: MODEL, input: text }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok)
          throw new ModerationUnavailableError(
            `OpenAI moderation HTTP ${res.status}`,
          );
        body = await res.json();
      } catch (e) {
        if (e instanceof ModerationUnavailableError) throw e;
        throw new ModerationUnavailableError("OpenAI moderation failed", {
          cause: e,
        });
      }
      const parsed = responseSchema.safeParse(body);
      if (!parsed.success)
        throw new ModerationUnavailableError(
          "OpenAI moderation: unexpected response",
          { cause: parsed.error },
        );
      const [r] = parsed.data.results;
      const categories: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(r!.categories))
        categories[k] = v === true;
      return { flagged: r!.flagged, categories, scores: r!.category_scores };
    },
  };
}
