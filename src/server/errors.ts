export type ErrorCode =
  | "unauthorized"
  | "not_found"
  | "forbidden"
  | "invalid"
  | "rate_limited"
  | "conflict";

export class DomainError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

export class UnauthorizedError extends DomainError {
  constructor() {
    super("unauthorized", "Not signed in");
  }
}

export class NotFoundError extends DomainError {
  constructor() {
    super("not_found", "Not found");
  }
}

export class ForbiddenError extends DomainError {
  /** Facts for the UI, e.g. the post's new status (VOTE-EC-09). */
  readonly details?: Record<string, string>;
  constructor(message: string, details?: Record<string, string>) {
    super("forbidden", message);
    if (details) this.details = details;
  }
}

export class ValidationError extends DomainError {
  readonly fieldErrors: Record<string, string>;
  constructor(fieldErrors: Record<string, string>) {
    super("invalid", "Invalid input");
    this.fieldErrors = fieldErrors;
  }
}

export class RateLimitedError extends DomainError {
  constructor(message: string) {
    super("rate_limited", message);
  }
}

export class ConflictError extends DomainError {
  readonly field: string;
  constructor(field: string, message: string) {
    super("conflict", message);
    this.field = field;
  }
}
