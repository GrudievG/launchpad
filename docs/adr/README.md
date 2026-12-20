# Architecture Decision Records

Format: Context → Decision → Alternatives considered → Consequences. Versions/facts checked by web search on 2026-12-03; recheck before starting.
New decisions: add the next number; never rewrite an accepted ADR — supersede it with a new one.

| ADR | Title | Status |
|---|---|---|
| [ADR-0001](0001-next-js-modular-monolith-on-vercel.md) | Next.js modular monolith on Vercel | Accepted |
| [ADR-0002](0002-better-auth-for-authentication-and-organizations.md) | Better Auth for authentication and organizations | Accepted |
| [ADR-0003](0003-drizzle-orm.md) | Drizzle ORM | Accepted |
| [ADR-0004](0004-neon-postgres.md) | Neon Postgres | Accepted |
| [ADR-0005](0005-inngest-for-background-jobs.md) | Inngest for background jobs | Accepted |
| [ADR-0006](0006-upstash-redis-for-rate-limiting.md) | Upstash Redis for rate limiting | Accepted |
| [ADR-0007](0007-pre-publish-moderation-hold-don-t-reject.md) | Pre-publish moderation: hold, don't reject; fail closed | Accepted |
| [ADR-0008](0008-account-deletion-anonymizes-instead-of-erasing.md) | Account deletion anonymizes instead of erasing | Accepted |
| [ADR-0009](0009-multi-tenancy-shared-tables-organization-id-everywhere.md) | Multi-tenancy: shared tables, `organization_id` everywhere, path-based routing | Accepted |
| [ADR-0010](0010-duplicate-detection-with-embeddings-pgvector.md) | Duplicate detection with embeddings + pgvector | Proposed (M2) |
| [ADR-0011](0011-emails-the-user-is-waiting-for-may-be-sent-in-the-request.md) | Emails the user is waiting for may be sent in the request | Accepted |
| [ADR-0012](0012-not-found-pages-may-stream-with-http-200.md) | Not-found pages may stream with HTTP 200 | Accepted |
| [ADR-0013](0013-moderation-classifier-may-run-in-the-request.md) | The moderation classifier may run in the request | Accepted |

## Settled without separate ADR
Resend (email), Sentry (errors), Vitest + Playwright (tests), GitHub Actions (CI), pnpm. Deferred: LLM provider, AI budget, Langfuse (M2); file storage — R2 vs others (M3).
