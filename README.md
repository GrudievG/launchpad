# Launchpad

Public feedback board, roadmap and changelog for software products, plus an admin dashboard. Multi-tenant SaaS built with Next.js 16, Better Auth, Drizzle + Neon, Inngest and Vercel.

> Status: planning done, implementation starting (M1). Setup steps and a demo link will appear here as slices ship.

## Docs
- [Project brief](docs/product/project-brief.md) — what and why
- [PRD](docs/product/prd.md) · [M1 scope](docs/product/m1-scope.md) · [Data model](docs/product/data-model.md) · [ERD](docs/product/erd.md)
- [Architecture decisions](docs/adr/README.md)
- [Feature specs](docs/specs/) — spec-driven workflow, one spec per feature
- [Environment variables](docs/ENVIRONMENT.md) — every variable, per environment (local, CI, preview, production)

## Getting started (local development)
Requirements: Node.js 22+, pnpm (version pinned in `package.json` → `packageManager`; `corepack enable` picks it up).

```bash
pnpm install
# create .env.local — see docs/ENVIRONMENT.md (never commit it)
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). The app lives in `src/app/`; pages auto-update as you edit.
In development, magic-link emails are not sent — the sign-in link is printed in the dev server console.

## Deployment
Deployed on [Vercel](https://vercel.com). Environment variables are set per environment (Production / Preview) in the Vercel project settings. Details will be added when M1.1 ships.
