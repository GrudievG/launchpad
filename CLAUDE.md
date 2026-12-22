# Launchpad

Public feedback board, roadmap and changelog + admin dashboard. Multi-tenant SaaS, portfolio project.
Product docs: docs/product/ (prd, m1-scope, data-model, erd, claude-code-kickoff). Decisions: docs/adr/. Feature specs: docs/specs/ (index in README.md).
Next.js framework guidance: see AGENTS.md (created by Next.js once the app is scaffolded).
UI work: follow DESIGN.md.

## Current state
M1.1 Skeleton is released and live at https://launchpad.grudievg.dev (PRs #2, #3, #4, #6; release PR #5): auth (magic link, GitHub, Google), organizations, CI, per-PR preview and the production deploy workflow. Specs AUTH and ORG are `done`.
M1.2 Public board is released (PR #13; release PR #16): posts, votes, comments with official replies, and OpenAI moderation with Inngest re-checks. Specs POST, VOTE, COMMENT and MOD are `done`; handoff in docs/handoffs/. Sentry is wired with optional env vars; the Sentry project is not created yet.
Git flow: Claude opens PRs (feature → development; release development → main) and never merges. Gleb merges every PR with rebase, so history is linear; no merge commits and no release branches unless Gleb asks. Never commit to main directly. Deploy needs one approval in the `production` environment. Setup and CI/CD: README.md; env reference: docs/ENVIRONMENT.md. Open questions for later slices: docs/specs/OPEN-QUESTIONS.md — settle the ones a slice needs before its brainstorming.

## Stack
Next.js 16 (App Router, Cache Components, Server Actions, React Compiler) · TypeScript strict · Tailwind + shadcn/ui ·
Better Auth (magic link, GitHub, Google, organization plugin) · Drizzle + Neon Postgres · Inngest · Upstash Redis ·
Resend · Sentry · Vitest · Playwright · pnpm. Deployed on Vercel.

## Commands
pnpm dev · pnpm lint · pnpm typecheck · pnpm test · pnpm test:e2e · pnpm db:generate · pnpm db:migrate (local/branch only)

## Spec-driven workflow (must follow)
- No feature code without a feature spec in docs/specs/ with status `ready`. If it doesn't exist or is `draft`, stop and say so.
- Use Superpowers: brainstorming (design spec → docs/superpowers/specs/) → writing-plans (→ docs/superpowers/plans/) → TDD execution → code review → verification before completion.
- The feature spec is the source of truth for behaviour. Design specs and plans reference feature-spec IDs (e.g. VOTE-AC-03).
- Every acceptance criterion and edge case has at least one test whose name starts with its ID: `it("VOTE-AC-03: …")`. Items marked **Deferred** (not in M1) need no test.
- If implementation must differ from the spec, update the feature spec in the same branch and tell me. Never silently diverge.
- Update docs/specs/README.md status when a feature moves (draft → ready → in-progress → done).
- After each slice (M1.1, M1.2, …) is released and smoke-checked, write a handoff in docs/handoffs/ using the template in docs/handoffs/README.md, and add it to that index.

## Architecture rules (must follow)
- Business logic lives in src/server/<domain>/ and must not import from next/* or React.
- Server Actions (src/actions/) are public POST endpoints: every action does auth check → org membership/role check → zod validation → call src/server. No exceptions.
- Every query on tenant data filters by organization_id; use the helpers in src/server/db/. Child tables use composite FKs (id, organization_id).
- Third-party UI only through src/components/primitives/. Never import @/components/ui/*, @radix-ui/*, sonner or lucide-react elsewhere.
- External services only through src/server/adapters/.
- Side effects (email, LLM calls) run in Inngest jobs, inside step.run(), with idempotency keys. Never send email inside a request.
  Exception (ADR-0011): emails the user is actively waiting for (magic link) may be sent in the request through the email adapter. Invites are not an exception.
  Exception (ADR-0013): the moderation classifier may be called in the request through the moderation adapter with a 2 s timeout; timeout/error → pending + Inngest re-check. Generative LLM calls are not an exception.
- Env vars only via src/lib/env.ts (zod-validated).
- Money in integer cents. IDs: uuid v7; URLs use public_id.

## Testing
- TDD: write the failing test first (red), then code (green), then refactor.
- Unit: permissions, merge logic, moderation decisions, counters. Integration: Server Actions against a test DB. E2E: one Playwright happy path per feature.

## Guardrails
- Ask before changing the data model or an ADR decision; propose a new ADR instead.
- Migrations: generate with drizzle-kit, never edit applied migrations, never run against production.
- Run lint, typecheck and tests before saying a task is done.
- Never read or print .env* files; never ask for secrets in chat.
