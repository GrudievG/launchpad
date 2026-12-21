import { env } from "@/lib/env";
import { fakeClassifier } from "./fake";
import { openAIClassifier } from "./openai";
import type { Classifier, ClassifierResult, ClassifyOptions } from "./types";

export type { Classifier, ClassifierResult, ClassifyOptions } from "./types";
export { ModerationUnavailableError } from "./types";

let override: Classifier | null = null;
let backend: Classifier | null = null;

export function setClassifierForTests(impl: Classifier | null): void {
  override = impl;
}

function current(): Classifier {
  if (override) return override;
  backend ??=
    env.MODERATION_PROVIDER === "openai"
      ? // env.ts's superRefine requires OPENAI_API_KEY when the provider is openai.
        openAIClassifier(env.OPENAI_API_KEY!)
      : fakeClassifier;
  return backend;
}

/** Throws ModerationUnavailableError when the classifier gives no answer. */
export function classify(
  text: string,
  opts: ClassifyOptions,
): Promise<ClassifierResult> {
  return current().classify(text, opts);
}
