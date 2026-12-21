import type { z } from "zod";
import {
  requireMember,
  requireUser,
  type SessionUser,
} from "@/server/auth/guards";
import type { Role } from "@/server/auth/roles";
import type { Member, Org } from "@/server/db/schema";
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type ErrorCode,
} from "@/server/errors";

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: {
        code: ErrorCode;
        message: string;
        fieldErrors?: Record<string, string>;
        /** E.g. `{ status }` on a vote rejected as closed (VOTE-EC-09). */
        details?: Record<string, string>;
      };
    };

export type Ctx = {
  user: SessionUser;
  member?: Member;
  org?: Org;
  headers: Headers;
};

/** Context of an org-scoped action: membership was checked, so both are set. */
export type OrgCtx = Ctx & { member: Member; org: Org };

type OrgOpts = { slugFrom: (input: unknown) => string; minRole: Role };
type Action<T> = (
  headers: Headers,
  rawInput: unknown,
) => Promise<ActionResult<T>>;

export function toResult(e: DomainError): ActionResult<never> {
  let fieldErrors: Record<string, string> | undefined;
  if (e instanceof ValidationError) fieldErrors = e.fieldErrors;
  else if (e instanceof ConflictError) fieldErrors = { [e.field]: e.message };
  const details = e instanceof ForbiddenError ? e.details : undefined;
  return {
    ok: false,
    error: {
      code: e.code,
      message: e.message,
      ...(fieldErrors ? { fieldErrors } : {}),
      ...(details ? { details } : {}),
    },
  };
}

export function fieldErrorsOf(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/**
 * Every Server Action goes through this: requireUser, then requireMember
 * (org-scoped only), then zod validation, then the handler.
 */
export function defineAction<S extends z.ZodType, T>(
  opts: { schema: S; org: OrgOpts },
  handler: (ctx: OrgCtx, input: z.infer<S>) => Promise<T>,
): Action<T>;
export function defineAction<S extends z.ZodType, T>(
  opts: { schema: S; org?: undefined },
  handler: (ctx: Ctx, input: z.infer<S>) => Promise<T>,
): Action<T>;
export function defineAction<S extends z.ZodType, T>(
  opts: { schema: S; org?: OrgOpts },
  // The overloads tie OrgCtx to `opts.org`; the body sets member/org then.
  handler: (ctx: OrgCtx, input: z.infer<S>) => Promise<T>,
): Action<T> {
  return async (headers, rawInput) => {
    try {
      const user = await requireUser(headers);
      const ctx: Ctx = { user, headers };
      if (opts.org) {
        let slug: unknown;
        try {
          slug = opts.org.slugFrom(rawInput);
        } catch {
          throw new NotFoundError();
        }
        if (typeof slug !== "string") throw new NotFoundError();
        const { org, member } = await requireMember(
          user.id,
          slug,
          opts.org.minRole,
        );
        ctx.org = org;
        ctx.member = member;
      }
      const parsed = opts.schema.safeParse(rawInput);
      if (!parsed.success)
        throw new ValidationError(fieldErrorsOf(parsed.error));
      return { ok: true, data: await handler(ctx as OrgCtx, parsed.data) };
    } catch (e) {
      if (e instanceof DomainError) return toResult(e);
      throw e;
    }
  };
}
