# Launchpad — Claude Code kickoff pack (v2)

Status: ready 2026-12-03. v2 adds the spec-driven workflow with Superpowers (§6–§8).
Source docs: docs/product/ (prd, m1-scope, data-model, erd, project-brief) and docs/adr/.

Confirmed on 2026-12-03:
- Subscriptions: author, voters and commenters are subscribed; unvote removes the subscription unless the user commented; unsubscribe link removes it.
- Keep `post_status_changes` history table.
- Rule: agent skills for every tool that publishes them are installed **at project level** and committed.
- Rule: third-party UI components are used **only through our own wrappers**.
- Rule: **spec-driven development with Superpowers; every feature has a spec from day one** (§6).

---

## 0. Pre-flight (accounts and secrets, ~1–2 h)
GitHub repo (public) · Vercel project linked to repo · Neon project (+ GitHub integration or API key for per-PR branches) · GitHub OAuth app (dev + prod callback URLs) · Google OAuth client · Resend account + sending domain (needs a domain you own) · Upstash Redis · Inngest account · Sentry project · OpenAI API key with a **hard monthly spend limit** (moderation only in M1).
Keep secrets in Vercel env vars and a local `.env.local` (git-ignored). Never paste secrets into Claude Code chat.

## 1. Repo layout
```
launchpad/
├─ CLAUDE.md                 # agent instructions (see §4)
├─ AGENTS.md                 # generated/maintained by Next.js (16.3+) — keep, reference from CLAUDE.md
├─ .claude/
│  ├─ settings.json          # shared permissions, hooks, enabled plugins (committed)
│  └─ skills/                # third-party + own skills (committed)
├─ skills-lock.json          # lock file written by the skills CLI (committed; check actual name)
├─ docs/
│  ├─ product/               # prd.md, m1-scope.md, data-model.md (copied from this project)
│  ├─ adr/                   # 0001-…md … one file per ADR
│  ├─ specs/                 # FEATURE specs — the "what" (§6), one per feature, living documents
│  │  ├─ README.md           # index: id, title, slice, status, links to design/plan/PR
│  │  ├─ _template.md
│  │  └─ VOTE-voting.md …
│  └─ superpowers/
│     ├─ specs/              # DESIGN specs — the "how", written by Superpowers brainstorming
│     └─ plans/              # implementation plans, written by Superpowers writing-plans
├─ src/
│  ├─ app/                   # routes only: pages, layouts, route handlers
│  │  ├─ (public)/[orgSlug]/ # board, post, roadmap, changelog
│  │  ├─ (app)/admin/        # workspace member area
│  │  └─ api/                # auth, inngest, webhooks
│  ├─ components/
│  │  ├─ ui/                 # shadcn-generated code — ONLY imported by primitives/
│  │  ├─ primitives/         # our wrappers: Button, Dialog, Toast, Icon… (public UI API)
│  │  └─ features/           # VoteButton, PostCard, StatusBadge… (use primitives only)
│  ├─ server/                # framework-free business logic, one folder per domain
│  │  ├─ posts/ votes/ comments/ moderation/ companies/ changelog/ notifications/
│  │  ├─ auth/               # Better Auth config + requireMember/requireUser helpers
│  │  ├─ db/                 # drizzle schema, client, tenant-scoped query helpers
│  │  └─ adapters/           # email (Resend), moderation (OpenAI), ratelimit (Upstash), jobs (Inngest)
│  ├─ actions/               # Server Actions: thin (auth → zod → server/*)
│  ├─ jobs/                  # Inngest functions
│  └─ lib/                   # env (zod-validated), utils
├─ drizzle/                  # generated migrations
└─ tests/ (unit, integration) · e2e/ (Playwright)
```

## 2. Rule: wrappers around third-party code (adapter pattern)
Why: the app depends on **our** small API, not on a vendor's. Swapping a library or writing a custom component touches one file, not fifty.

UI:
- shadcn/ui copies component source into `src/components/ui/`. That code is ours, but it is built on Radix/Base UI, `sonner`, `lucide-react` etc. Treat it as vendor code: regenerate/update freely, never edit app logic into it.
- App and feature code imports **only** from `@/components/primitives`. Primitives expose a minimal, app-specific props API (e.g. `<Button variant="primary|secondary|ghost|danger" size="sm|md" loading>`), not the underlying library's full API.
- Icons through one `<Icon name="…" />` primitive. Toasts through `toast.success/error` from our module.
- Enforce with ESLint `no-restricted-imports`: block `@/components/ui/*`, `@radix-ui/*`, `@base-ui-components/*`, `sonner`, `lucide-react` everywhere except `src/components/primitives/**`.
- Don't over-wrap: add a primitive when a feature needs it; keep props to what the app uses.

Non-UI (same principle): `server/adapters/` hides Resend, OpenAI moderation, Upstash, Inngest client. Business logic calls interfaces like `sendEmail()`, `moderateText()`, `rateLimit()`. Bonus: adapters are easy to fake in tests.

## 3. Rule: agent skills and plugins at project level
The `skills` CLI installs into the project's agent folder by default (`./.claude/skills/` for Claude Code) — commit it so teammates get the same skills on clone. Use `-a claude-code` to target Claude Code only, `-y` for non-interactive.

Verified to exist (Dec 2026):
```bash
npx skills add vercel/next.js -a claude-code                                     # Next.js workflow skills (version-matched)
npx skills add vercel-labs/agent-skills --skill vercel-react-best-practices -a claude-code
npx skills add better-auth/skills -a claude-code
npx skills add neondatabase/agent-skills -s neon -s neon-postgres -a claude-code
npx skills add inngest/inngest-skills -a claude-code
npx skills add shadcn/ui -a claude-code                                          # activates when components.json exists
```
Check at start (not verified): Drizzle, Resend, Sentry, Upstash, Playwright — `npx skills add <owner/repo> --list` or skills.sh; prefer official publishers.

**Superpowers** is a plugin (skills + a session-start hook), not just skills — install it as a plugin, not via the skills CLI:
- In Claude Code: `/plugin install superpowers@claude-plugins-official`
- Make it project-level so teammates get it: add to `.claude/settings.json` (verify key names in current Claude Code docs):
  `"enabledPlugins": { "superpowers@claude-plugins-official": true }`
- Pin and update deliberately; read release notes — skill behaviour changes between versions.

Notes:
- Next.js 16.3+ `next dev` also writes version-matched agent docs and `AGENTS.md`; reference it from CLAUDE.md.
- Inngest also offers a Claude Code plugin with MCP wiring to the local dev server — optional.
- Review third-party skills before committing them, like dependencies.
- Teammates restore skills from the lock file (`npx skills experimental_install` in 2026 — check `npx skills --help`).
- Own skills: create only after repeating a task 2–3 times (e.g. "add a Server Action with auth + zod + test", "add a primitive wrapper", "write a feature spec").

## 4. Starter CLAUDE.md
See `/CLAUDE.md` in the repo root (the live version).

## 5. Shared settings (.claude/settings.json) — starting point
Verify the exact schema against current Claude Code docs before committing. The committed file starts without hooks (no package.json yet); add these hooks in M1.1:
```json
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "pnpm exec prettier --write \"$CLAUDE_FILE_PATHS\" && pnpm exec eslint --fix \"$CLAUDE_FILE_PATHS\" || true" }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "pnpm typecheck" }] }
    ]
  }
}
```
Hook = something that must always happen (format, typecheck). Permission deny = something that must never happen (read secrets, push to prod DB). Personal overrides go in `.claude/settings.local.json` (git-ignored).

## 6. Spec-driven model: three document levels
| Level | Folder | Answers | Written | Lifetime |
|---|---|---|---|---|
| Feature spec | `docs/specs/<ID>-<name>.md` | **What** the feature does and why; acceptance criteria; edge cases; permissions | Day one (all features), refined just before building | Living — updated whenever behaviour changes |
| Design spec | `docs/superpowers/specs/YYYY-MM-DD-<topic>-design.md` | **How** to build one chunk: components, data flow, trade-offs | Superpowers brainstorming, right before implementation | Snapshot of a decision |
| Plan | `docs/superpowers/plans/…` | **Which tasks**, in which order, with which tests | Superpowers writing-plans | Done when executed |

"Specs from day one" = every feature in the roadmap gets a feature spec file on day one:
- M1 features: full specs (status `ready`), derived from m1-scope.md — most content already exists.
- M2–M5 features: short stub specs (status `draft`): goal, rough scope, open questions. Deepened before their milestone. Writing full specs for AI features now would be waste — the M1 experience will change them.

Feature IDs: AUTH, ORG, MEMBER, POST, VOTE, COMMENT, MOD, COMPANY, INBOX, MERGE, ROADMAP, CHANGELOG, NOTIFY, DEMO, DELETE (M1) · DUP, ASK, IMPORT, GHDRAFT, TRIAGE, MCP, IDENTIFY (later).
Acceptance criteria IDs `VOTE-AC-01`, edge cases `VOTE-EC-01` → used in test names → traceability (you can prove each requirement is tested).

Feature spec template: `docs/specs/_template.md`.

## 7. Session prompts
Kept in the planning project; Session 1 (M1.1) prompt:
```
Implement slice M1.1 "Skeleton" using Superpowers. Feature specs: docs/specs/AUTH-*.md, ORG-*.md (status ready).
Use the brainstorming skill to produce a design spec for M1.1 in docs/superpowers/specs/, ask me questions where the feature specs leave choices open, and wait for my approval. Then use writing-plans; I approve the plan; then execute with TDD in a git worktree.

M1.1 contents:
1. create-next-app (Next.js 16, TS strict, Tailwind, App Router), pnpm, ESLint + Prettier, src/ layout from docs (kickoff §1), env validation with zod.
2. Install project-level agent skills (kickoff §3) and commit them with the lock file.
3. shadcn/ui init + primitives layer (Button, Input, Card, Toast, Icon) + ESLint no-restricted-imports rule.
4. Drizzle + Neon: Better Auth tables + organization extra fields; migrations; seed script skeleton.
5. Better Auth: magic link (Resend adapter; dev logs link to console), GitHub, Google, organization plugin (owner/admin/member), verified-email-only account linking.
6. Flows per AUTH and ORG specs: sign in/out, create organization (slug rules, reserved words), default board, org switcher, requireUser/requireMember helpers.
7. CI (GitHub Actions): lint, typecheck, unit tests, migration check, Neon branch per PR, Playwright smoke test.
8. Deploy to Vercel; README with setup steps.
Out of scope: posts, voting, admin inbox, emails other than magic link.

Tests are named with spec IDs (AUTH-AC-01 …). Stop for my review after steps 4, 5 and 8. Update spec status in docs/specs/README.md at the end.
```
Note for step 1: `create-next-app .` refuses a non-empty folder (README.md, CLAUDE.md, .claude/ conflict). Scaffold into a temp folder and move the files in, or let Claude Code handle it.

## 8. Workflow advice
1. **Approve, don't rubber-stamp.** Superpowers asks you to approve the design and the plan — this is where you add value. Read the plan's tests: if the test list is wrong, the code will be wrong.
2. **One feature = one branch/worktree = one PR.** The PR description links the feature spec, design spec, plan, and lists the AC IDs it covers.
3. **Fresh context per phase.** Start a new session (or `/clear`) between brainstorming, planning and long execution runs. The spec and plan files carry the intent, not the chat history.
4. **Specs stay true.** If code needs to differ from the spec, change the spec in the same PR. A stale spec is worse than none.
5. **Scale the ceremony.** Full brainstorm → plan for features; a typo or a one-line fix doesn't need a design spec, but still needs a test and your review.
6. **Read the diff yourself** before merging — especially auth checks, `organization_id` filters, and migrations.
7. **Keep a lessons log.** When you correct Claude twice for the same thing, add a rule to CLAUDE.md. When you repeat a workflow 2–3 times, turn it into a project skill.
8. **Watch cost and time.** Superpowers uses more tokens per feature than plain prompting. Measure for a week and adjust.
9. **Retro per slice.** After each slice, come back to the planning project: what slowed you down, what to change in CLAUDE.md / specs / skills.
10. **Deploy every slice.** A slice isn't done until it's live, with the README updated.

## 9. Order of work
Session 0 (specs) → M1.1 → UI design session (board, post page, submit flow, vote states) → M1.2 → admin inbox design → M1.3 → M1.4 → retro → M2 spec deepening.
