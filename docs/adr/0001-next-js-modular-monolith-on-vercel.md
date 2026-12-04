# ADR-0001: Next.js modular monolith on Vercel

Status: Accepted · Date: 2026-12-03

## Context
One developer, ~20 h/week, needs a full SaaS with background work. No mobile client, no public API at scale, no long CPU jobs, no WebSockets in M1.

## Decision
Single Next.js 16 app on Vercel. Server Components for reads, Server Actions for mutations, Route Handlers for webhooks/job endpoints. Business logic in framework-free modules (`src/server/<domain>/*.ts`); actions and handlers stay thin (auth check → Zod validation → call module).

## Alternatives
Separate NestJS API + Next.js frontend (more infra, no extra value at this scale — covered by the Matchday project instead). Self-hosted Docker on a VPS (also Matchday's story).

## Consequences
One repo, one deploy, preview deployments per PR. Long or scheduled work must go to a job runner (ADR-0005). Modules can be moved to a separate backend later without rewrite.
