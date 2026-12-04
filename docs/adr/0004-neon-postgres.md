# ADR-0004: Neon Postgres

Status: Accepted · Date: 2026-12-03

## Context
Serverless functions, need per-PR databases for preview deployments and Playwright, pgvector in M2.

## Decision
Neon Postgres with its serverless driver / pooled connection; a branch per PR created in CI.

## Alternatives
Supabase — all-in-one (DB, auth, S3-compatible storage, cron, queues), but free projects pause after 7 days of low activity, branching not on free plan (paid preview branches outside the spend cap), and its main value (client-side queries via its API + RLS) is unused with Server Actions + Drizzle.

## Consequences
Free branching and scale-to-zero. Storage chosen separately in M3.
