# Environment variables

Every variable the app, scripts, tests and pipelines read — names, rules and where each one is set.
Values never go in this file or in git. The app reads env only through `src/lib/env.ts` (zod-validated at startup; a bad or missing value fails fast with the variable name).

## App variables (`src/lib/env.ts`)

| Name | Required | Allowed / format | Notes |
|---|---|---|---|
| `DATABASE_URL` | yes | Postgres URL | App runtime connection. On Vercel use the Neon **pooled** URL. |
| `BETTER_AUTH_SECRET` | yes | ≥ 32 chars | Signs sessions. Generate with `openssl rand -base64 32`. Different per environment. |
| `BETTER_AUTH_URL` | yes, except on previews | URL | Public base URL, e.g. `http://localhost:3000`. Not needed when `VERCEL_ENV=preview` and `VERCEL_URL` is set (the app uses `https://$VERCEL_URL`). |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | yes | non-empty | GitHub OAuth app. Callback: `<BETTER_AUTH_URL>/api/auth/callback/github`. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | yes | non-empty | Google OAuth client. Callback: `<BETTER_AUTH_URL>/api/auth/callback/google`. |
| `EMAIL_TRANSPORT` | yes | `console` \| `file` \| `resend` | `resend` is required in production and allowed only there. `file` is not allowed on Vercel. |
| `EMAIL_FROM` | yes | e.g. `Launchpad <noreply@example.com>` | In production: an address on a domain verified in Resend. |
| `EMAIL_OUTBOX_DIR` | if `EMAIL_TRANSPORT=file` | path | Where the file transport writes emails (used by e2e). |
| `RESEND_API_KEY` | if `EMAIL_TRANSPORT=resend` | | |
| `RATE_LIMIT_BACKEND` | yes | `memory` \| `upstash` | `upstash` required in production; `memory` not allowed on Vercel. |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | if `RATE_LIMIT_BACKEND=upstash` | URL / token | Upstash Redis REST credentials. |
| `MODERATION_PROVIDER` | yes | `openai` \| `fake` | Content classifier (ADR-0013). `fake` is scripted by text markers (`[[fake:flag]]`, `[[fake:timeout]]`) for local dev and tests and is refused on Vercel (MOD-AC-09). Non-secret. |
| `OPENAI_API_KEY` | if `MODERATION_PROVIDER=openai` | OpenAI key | Restricted project key with **Moderations** permission only: one key named `launchpad-production`, another `launchpad-preview`. If the key expires or is revoked the classifier fails closed — all new content is held as pending until the key is replaced. Mark **Sensitive**. |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | on Vercel | Inngest keys | Set by the Inngest Vercel integration (Production + Preview). Not needed locally with `INNGEST_DEV=1`. |
| `INNGEST_DEV` | — | `1` | Local and CI only: the SDK talks to the Inngest dev server (`http://localhost:8288`) and skips signature checks. Refused on Vercel. |
| `MODERATION_RECHECK_BACKOFF_SCALE` | — | number in (0, 1] | Local/CI tests only: multiplies the moderation re-check backoffs so e2e can watch a re-check. Refused on Vercel. |
| `INNGEST_ENV` | previews | branch name | Inngest branch environment of a preview. `preview.yml` passes the PR's head branch at build and deploy (the project isn't connected to Git, so Vercel's `VERCEL_GIT_COMMIT_REF` is empty). Required on previews, refused in production. Don't set it in the Vercel dashboard. |
| `SENTRY_DSN` | — | Sentry DSN (URL) | Server error reporting. Unset: `reportError` writes one structured `console.error` line and Sentry is never initialised (uncaught request errors are still logged by Next). Not a secret — don't mark it Sensitive (`vercel pull` would hide it and build-time validation would fail). |
| `NEXT_PUBLIC_SENTRY_DSN` | — | same value as `SENTRY_DSN` | Browser error reporting. **Inlined at build time**: it must be set in Vercel *before* the build; `vercel pull` delivers it to the Actions build because it is not Sensitive. Changing it needs a rebuild. Unset: Sentry is never initialised in the browser. Read directly in `src/instrumentation-client.ts` (the browser can't import `env.ts`). |
| `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` | — | Sentry org slug / project slug / org auth token | Build time only: source-map upload by `withSentryConfig` in `next.config.ts` (which reads them from `process.env`, since it loads before the app env). The upload runs only when all three are set; otherwise it is skipped silently and stack traces in Sentry stay minified. Set in GitHub Actions, not Vercel (see below). |
| `VERCEL_ENV`, `VERCEL_URL` | — | set by Vercel | Never set these in Vercel or `.env.local`. Exception: `preview.yml` sets them for the `vercel build` step only (placeholder `VERCEL_URL`) so build-time env validation passes; the deployment gets the real values from Vercel at runtime. |

Vercel variables marked **Sensitive** (`BETTER_AUTH_SECRET`, `UPSTASH_*`, `OPENAI_API_KEY`; the `INNGEST_*` keys get placeholders too in case the integration stores them as Sensitive) are not returned by `vercel pull`, so `preview.yml` gives the build step placeholders for them. They are only validated at build time; the deployment reads the real values at runtime. If you mark another validated variable Sensitive, add a placeholder for it there too.

## Script and tooling variables

| Name | Read by | Notes |
|---|---|---|
| `DATABASE_URL` | `pnpm db:migrate`, `drizzle-kit`, integration tests | Migrations need the **direct** (non-pooled) URL on Neon. Integration tests default to `postgres://postgres:postgres@localhost:5433/launchpad_test` and refuse any database not ending in `_test`. |
| `SEED_ALLOWED` | `pnpm db:seed` | Must be `1`. The seed also refuses when `VERCEL_ENV=production`. It loads the full app env. |
| `E2E_DATABASE_URL` | `playwright.config.ts` | Optional; default `postgres://postgres:postgres@localhost:5433/launchpad_e2e`. |
| `CI` | Playwright | Set by GitHub Actions. |

Unit, integration and e2e tests set their own dummy env in `vitest.config.ts` / `playwright.config.ts` and read no `.env` file.

## Local development

1. `docker compose up -d` — Postgres 18 on **host port 5433**, with databases `launchpad`, `launchpad_test`, `launchpad_e2e`.
2. Create `.env.local` (git-ignored; `.env.example` is the template):

   | Name | Local value |
   |---|---|
   | `DATABASE_URL` | `postgres://postgres:postgres@localhost:5433/launchpad` |
   | `BETTER_AUTH_SECRET` | `openssl rand -base64 32` |
   | `BETTER_AUTH_URL` | `http://localhost:3000` |
   | `GITHUB_CLIENT_*`, `GOOGLE_CLIENT_*` | a dev OAuth app with callbacks on `http://localhost:3000`, or placeholders if you only use magic links |
   | `EMAIL_TRANSPORT` | `console` (magic link printed in the dev server output) |
   | `EMAIL_FROM` | any, e.g. `Launchpad <noreply@example.com>` |
   | `RATE_LIMIT_BACKEND` | `memory` |
   | `MODERATION_PROVIDER` | `fake` (or `openai` with your own `OPENAI_API_KEY`) |
   | `INNGEST_DEV` | `1`; run the dev server with `npx --yes inngest-cli@<INNGEST_CLI_VERSION in e2e/helpers/inngest.ts> dev -u http://localhost:3000/api/inngest --no-discovery` |

3. `pnpm db:migrate` and `pnpm db:seed` run through `tsx`, which does **not** load `.env.local` (Next.js does that only for `next dev/build/start`). Pass it explicitly:

   ```bash
   pnpm exec tsx --env-file=.env.local scripts/migrate.ts
   SEED_ALLOWED=1 pnpm exec tsx --env-file=.env.local scripts/seed.ts
   pnpm dev
   ```

   Sign in as `seed@launchpad.local` (owner of org `acme`).

## GitHub Actions

| Where | Kind | Name | Used by |
|---|---|---|---|
| Repo → Secrets | secret | `NEON_API_KEY` | `preview.yml` (create/delete Neon branches) |
| Repo → Secrets | secret | `VERCEL_TOKEN` | `preview.yml`, `deploy.yml` |
| Repo → Secrets | secret | `VERCEL_AUTOMATION_BYPASS_SECRET` | `preview.yml` (Sync Inngest app): Vercel → Deployment Protection → Protection Bypass for Automation; the same value as the Inngest integration's deployment protection key |
| Repo → Variables | variable | `NEON_PROJECT_ID` | `preview.yml` |
| Repo → Variables | variable | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | `preview.yml`, `deploy.yml` |
| Repo → Secrets | secret | `SENTRY_AUTH_TOKEN` | `preview.yml`, `deploy.yml` Build step (source-map upload). Optional: unset → no upload. Org auth token (scope: project releases / source maps). |
| Repo → Variables | variable | `SENTRY_ORG`, `SENTRY_PROJECT` | `preview.yml`, `deploy.yml` Build step. Optional: unset → no upload. |
| Environment `production` → Secrets | secret | `DATABASE_URL` | `deploy.yml` release job (migrate step) — Neon main branch, **direct** URL |
| Environment `production` → Required reviewers | protection rule | repo owner | Pauses `deploy.yml`'s single release job until approved, so a release needs one approval. Leave "Prevent self-review" off while there is a single reviewer. |

`ci.yml` uses no secrets: it runs against Postgres service containers with dummy values.

## Vercel project

The project is **not connected** to the Git repo (`vercel.json` disables Git deployments); GitHub Actions deploys with `vercel deploy --prebuilt`.

| Name | Preview | Production |
|---|---|---|
| `DATABASE_URL` | **don't set** — the workflow passes the PR branch's pooled URL per deployment | Neon main branch, pooled URL |
| `BETTER_AUTH_URL` | **don't set** (derived from `VERCEL_URL`) | `https://launchpad.grudievg.dev` |
| `BETTER_AUTH_SECRET` | set (own value) | set (own value) |
| `GITHUB_CLIENT_ID` / `_SECRET` | placeholders (OAuth can't complete on preview URLs) | production OAuth app |
| `GOOGLE_CLIENT_ID` / `_SECRET` | placeholders | production OAuth client |
| `EMAIL_TRANSPORT` | `console` (magic links in function logs) | `resend` |
| `EMAIL_FROM` | set | `Launchpad <noreply@mail.grudievg.dev>` (Resend domain `mail.grudievg.dev`) |
| `RESEND_API_KEY` | — | set |
| `RATE_LIMIT_BACKEND` | `upstash` | `upstash` |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | set | set |
| `MODERATION_PROVIDER` | `openai` | `openai` |
| `OPENAI_API_KEY` | `launchpad-preview` key (Sensitive) | `launchpad-production` key (Sensitive) |
| `INNGEST_EVENT_KEY` / `INNGEST_SIGNING_KEY` | set by the Inngest integration | set by the Inngest integration |
| `INNGEST_DEV`, `MODERATION_RECHECK_BACKOFF_SCALE` | **don't set** | **don't set** |
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | optional, same DSN for both (not Sensitive) | optional, same DSN for both (not Sensitive) |
| `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` | **don't set** — the build runs in GitHub Actions, which passes them from repo secrets/variables | **don't set** |

## OAuth callback URLs

- Local: `http://localhost:3000/api/auth/callback/github`, `http://localhost:3000/api/auth/callback/google`
- Production: `https://launchpad.grudievg.dev/api/auth/callback/github`, `https://launchpad.grudievg.dev/api/auth/callback/google`
