# Launchpad - project brief (starting point for PRD and feature list)

Status: concept agreed on 2026-12-02. Next step: write the PRD, data model and feature list by milestone. Implementation will happen in separate Claude Code sessions and repos.

## 1. Why this project exists
- Goal: learn current Next.js/React and AI-feature skills, and have GitHub evidence for employers (fullstack job search).
- Must be small enough to finish, but cover what the market asks for: modern Next.js, real auth/storage/DB, background jobs, AI features that go beyond a chat wrapper.
- Not a startup. The pitch only needs to be realistic. Similar tools exist (Canny is the best known), and that is fine.
- Portfolio rule: one finished project beats three half-built ones. Each milestone must end in a deployable app.
## 2. Product in simple words
Launchpad is a public feedback board, roadmap and changelog for a software product, plus a private admin dashboard.

Example: a company called Acme Notes gets requests by email, chat, calls, reviews. With Launchpad:
1. A customer opens feedback.acme.com, posts "Please add dark mode" and votes on other ideas.
2. The Acme team sees everything in one dashboard, merges duplicates, sets a status (Planned, In progress, Shipped) and replies once to everyone.
3. When the feature ships, the team publishes a changelog entry and everyone who voted gets an email.
### Pitch (customer's point of view)
Problem: customers ask for things in five places, nobody has the full picture, you build what the loudest person asks for, and customers wonder if anyone listens.

What customers see: board of ideas sorted by votes, roadmap (Planned / In progress / Shipped), changelog, email when something they voted for ships.

What the team sees: every idea in one place with vote counts and who voted, tools to merge duplicates, set status, reply once to everyone, and answers to questions such as "what do paying customers want most?"

Benefits: customers feel heard; no answering the same request twenty times; decisions based on numbers; changelog stays current.

## 3. Scope decisions made so far
- Two AI directions are both in scope, in one repo: (1) AI layer on the board, (2) "Ask your data" admin analytics.
- Document intake idea becomes an "import feedback" feature inside Launchpad (upload CSV/PDF/support export, AI proposes items, human approves in a review queue). A standalone invoice product was rejected as unrelated.
- The incident assistant belongs to Matchday (see matchday-backend-parked.md), not Launchpad.
- Rejected idea: a CV-vs-job-post matcher (anyone can paste both into a chat app, no moat).
- Why AI here: each feature needs the product's own data, stored state, background work, or a human approval step, which a chat window cannot give.
## 4. AI features
| Feature | What it does | Needs |
|---|---|---|
| Duplicate check | While typing a new idea, suggests similar existing posts ("same as dark mode?") | Existing posts as data. pgvector or batched LLM comparison is enough; no deep vector DB or RAG work wanted |
| Ask your data | Admin asks in plain language, gets a streamed answer with a chart | Read-only DB role, schema allowlist, query timeout, row limit, prompt-injection defense |
| Import and extract | Upload file, background job extracts proposed feedback items, human approves in review queue | File storage, job queue, structured output, review UI, dedupe against existing posts |
| Draft changelog | A merged GitHub PR triggers a draft entry; admin edits and publishes | GitHub App, webhook, queue, idempotency |
| Triage assistant (optional) | Suggests tags, priority and reply drafts; a human sends | Product data |
| MCP server (optional) | Exposes the board as tools so any agent can query it | Demand for MCP is growing and it is cheap to build |

Cross-cutting AI engineering to show: small eval suite running in CI (fixed cases, scored outputs, catches worse answers after prompt changes), per-user cost and token limits, telemetry/tracing of LLM calls, model fallback, prompt injection defense (user posts and uploaded files are untrusted input), human approval before anything is published or sent.

## 5. Draft tech stack (to confirm in the PRD)
Versions checked by web search on 2026-12-01; recheck before starting.
- Next.js 16.4 (released 2026-10-06). The Next.js team now recommends Cache Components for every app and says it becomes the default in Next.js 17; new create-next-app projects enable it by default. Features to use: use cache and cache lifetimes, Suspense streaming, Partial Prefetching, ensureStatic for static pages. Ships with React 19.3 (stable View Transitions, Fragment Refs). Also use Server Actions, useOptimistic for voting, React Compiler.
- AI SDK 7 (Vercel): agents, per-tool approvals, telemetry (OpenTelemetry), single reasoning option, MCP apps. AI Elements (shadcn/ui-based chat components) for the UI.
- Tailwind and shadcn/ui; TypeScript; Zod-validated env vars.
- Postgres: Neon or Supabase. ORM: Drizzle or Prisma (undecided). Migrations run in CI.
- Auth: Auth.js, Better Auth or Clerk (undecided). GitHub OAuth plus email magic link; organizations and roles to show RBAC.
- File storage: Cloudflare R2, S3 or Vercel Blob with presigned direct uploads.
- Email: Resend.
- Background jobs: Inngest, Trigger.dev or QStash (serverless functions time out).
- Rate limiting and cache: Upstash Redis (protects voting and AI endpoints).
- Errors and tracing: Sentry, OpenTelemetry, Langfuse for LLM traces.
- CI/CD: GitHub Actions, preview deployments, Playwright e2e against previews (Neon branching can give each PR its own database).
- Hosting: Vercel, or Docker on a VPS (self-hosting teaches more and reuses Matchday deploy skills).
- Minimum viable stack: Vercel, Neon, Better Auth or Auth.js, R2, Resend, Inngest, Upstash. Roughly six services with free tiers (limits change, verify). Real cost is only AI calls, so set a hard monthly spend limit on the API key.
  Other things to include: seed data and a demo login for reviewers, custom domain, privacy and terms page, account deletion, multi-tenant routing (one board per customer organization), SEO and social images, accessibility, Core Web Vitals.

## 6. Suggested milestones
1. Launchpad without AI: auth, organizations and roles, board, voting (optimistic UI), admin dashboard, statuses, changelog, email notifications. Covers all Next.js and infrastructure work. Deploy early.
2. Duplicate check, then Ask your data.
3. Import and review queue.
4. GitHub changelog drafts (drop first if time runs short; keep the import).
5. Optional: triage assistant, MCP server.
   Rough effort guess: 3-4 weeks for the non-AI base plus AI features; unverified estimate.
## 7. Claude Code practice (user wants to improve here)
User has completed Anthropic Academy courses on Claude Code, skills and subagents and has used the Superpowers workflow (spec, plan, implementation with tests, subagent review). Has not yet built custom skills or subagents. Plan: write CLAUDE.md early; add permissions and hooks (format and type-check after edits, block risky commands); create a skill or subagent only after repeating a task two or three times.

## 8. Repo presentation checklist (evidence for employers)
Live demo, demo login, architecture diagram, short "problems I solved" section, ADRs for key choices, screenshots or GIF, test and CI badges, README with setup steps.

## 9. Open questions for the PRD
- Target user: one fictional company with seeded data, or real multi-tenant sign-up?
- Voting rules: anonymous or logged in? One vote per user? Weighting by customer plan?
- Which customer attributes exist (plan, company) so "Ask your data" has something to analyze?
- Email scope: only status-change and shipped notifications, or digests too?
- Choose ORM, auth library and job runner (decision records).
- Embeddings (pgvector) or LLM comparison for duplicate detection?
- Model/provider choice and monthly AI budget.
- Hosting: Vercel only, or also a self-hosted variant?
- Data model draft: organizations, memberships and roles, boards, posts, votes, comments, statuses, tags, changelog entries, import jobs and review items, AI usage log.
## 10. Related notes
- Matchday backend (parked): matchday-backend-parked.md in this project.
- User preference for the next session: start with PRD, then data model and feature list by milestone, saved to this project.
 