# Launchpad

Public feedback board, roadmap and changelog for software products, plus an admin dashboard. Multi-tenant SaaS (portfolio project).

> Status: M1.1 Skeleton is live at https://launchpad.grudievg.dev (auth, organizations, CI/CD). Feedback boards arrive in M1.2.

## Stack
Next.js 16 (App Router, Cache Components, Server Actions, React Compiler) · TypeScript strict · Tailwind + shadcn/ui · Better Auth (magic link, GitHub, Google, organization plugin) · Drizzle + Neon Postgres · Upstash Redis · Resend · Vitest · Playwright · pnpm. Deployed on Vercel via GitHub Actions. (Inngest and Sentry arrive in later slices.)

## Local setup
Requirements: Node.js 24 (same as CI and Vercel), pnpm (`corepack enable` picks up the pinned version), Docker.

```bash
docker compose up -d        # Postgres 18 on host port 5433; databases launchpad, launchpad_test, launchpad_e2e
pnpm install
cp .env.example .env.local  # then fill in values; see docs/ENVIRONMENT.md. Never commit it.

# db:migrate / db:seed run through tsx, which does not load .env.local, so pass it explicitly:
pnpm exec tsx --env-file=.env.local scripts/migrate.ts
SEED_ALLOWED=1 pnpm exec tsx --env-file=.env.local scripts/seed.ts

pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in as `seed@launchpad.local` (owner of org Acme: admin at `/admin/acme`, public board at `/acme`). The seed is idempotent and gives the Acme board sample ideas across statuses, votes, comments, an official reply and one post of yours awaiting approval; it never calls a real moderation provider. With `EMAIL_TRANSPORT=console` the magic link is printed in the dev-server console.

## Tests
```bash
pnpm lint && pnpm typecheck
pnpm test        # unit + integration (needs the Docker Postgres)
pnpm test:e2e    # Playwright happy path (needs the Docker Postgres)
```
Every acceptance criterion and edge case in `docs/specs/` has a test whose name starts with its ID (e.g. `AUTH-AC-03: ...`).

## Branch flow
feature branch → PR into `development` → release PR `development` → `main`. Merging to `main` deploys to production.
Protect `development` and `main` with rulesets: require pull requests and the CI jobs as required checks. The check names are the bare job names `lint`, `typecheck`, `unit`, `integration`, `migrations`, `e2e` (not `ci / …`). CI runs on pull requests only and nothing re-runs it after merge, so these checks are the only gate before production. On `main`, leave "require branches to be up to date" off: release PRs use a merge commit, so `development` never contains `main`'s merge commits and could never be up to date. The merge result still has exactly `development`'s tree.

## CI/CD
The Vercel project is not connected to Git (`vercel.json` disables Git deployments); GitHub Actions is the only deployer.

```mermaid
flowchart LR
  PR[Pull request] --> CI[ci.yml: lint, typecheck, unit, integration, migrations, e2e]
  PR --> PV[preview.yml]
  PV --> PB[vercel build]
  PB --> NB[Neon schema-only branch preview/pr-N, reset + migrate + seed]
  NB --> VP[Vercel preview deploy + sticky PR comment]
  PR -. closed .-> DEL[Delete Neon branch]
  Main[Push to main] --> D[deploy.yml: approval]
  D --> B[vercel build --prod]
  B --> MIG[migrate production DB]
  MIG --> VD[vercel deploy --prebuilt --prod]
```

- `ci.yml` — runs on pull requests into `development` and `main`.
- `preview.yml` — per-PR preview with its own seeded Neon branch. Magic links on previews are in Vercel function logs (Vercel → Deployment → Logs, or `vercel logs --deployment <url>`). Previews sit behind Vercel Deployment Protection, and OAuth sign-in does not work on them.
- `deploy.yml` — production, one job in the `production` environment (one approval): `vercel build --prod` → `pnpm db:migrate` against the production database → `vercel deploy --prebuilt --prod`. A failed build never touches the database. Production is never seeded.

### Required secrets and variables (names only; details in [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md))
- GitHub repo secrets: `NEON_API_KEY`, `VERCEL_TOKEN`
- GitHub repo variables: `NEON_PROJECT_ID`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`
- GitHub environment `production` secret: `DATABASE_URL` (Neon main branch, direct connection)
- Vercel Production env: `DATABASE_URL` (pooled), `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `GITHUB_CLIENT_ID`/`_SECRET`, `GOOGLE_CLIENT_ID`/`_SECRET`, `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `EMAIL_FROM`, `RATE_LIMIT_BACKEND=upstash`, `UPSTASH_REDIS_REST_URL`/`_TOKEN`
- Vercel Preview env: see the table in ENVIRONMENT.md (no `DATABASE_URL`; the workflow passes it per PR)

### OAuth callback URLs
- Local: `http://localhost:3000/api/auth/callback/github` and `.../google`
- Production: `<production URL>/api/auth/callback/github` and `.../google`

## Docs
- [Project brief](docs/product/project-brief.md) · [PRD](docs/product/prd.md) · [M1 scope](docs/product/m1-scope.md) · [Data model](docs/product/data-model.md) · [ERD](docs/product/erd.md)
- [Architecture decisions](docs/adr/README.md)
- [Feature specs](docs/specs/README.md) — spec-driven workflow, one spec per feature
- [Environment variables](docs/ENVIRONMENT.md) — every variable, per environment (local, CI, preview, production)
