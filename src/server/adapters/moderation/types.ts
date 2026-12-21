export type ClassifierResult = {
  flagged: boolean;
  categories: Record<string, boolean>;
  scores: Record<string, number>;
};

export type ClassifyOptions = {
  timeoutMs: number;
  /** "request": in a Server Action (ADR-0013); "job": in the Inngest re-check. */
  phase: "request" | "job";
};

export type Classifier = {
  classify(text: string, opts: ClassifyOptions): Promise<ClassifierResult>;
};

/** The classifier gave no usable answer (timeout, HTTP error, bad body). Fail closed. */
export class ModerationUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ModerationUnavailableError";
  }
}
