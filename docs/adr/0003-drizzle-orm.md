# ADR-0003: Drizzle ORM

Status: Accepted · Date: 2026-12-03

## Context
Need type-safe queries, migrations in CI, raw SQL for aggregates, pgvector, possible RLS, read-only queries for "Ask your data".

## Decision
Drizzle (latest stable at project start; 1.0 was in beta in Sept 2026 — pin the version). Migrations generated with drizzle-kit, applied in CI.

## Alternatives
Prisma 7 — closed the performance gap (Rust engine removed), nicer schema DSL and Studio; but in Nov 2026 `npm install prisma` installs a Prisma 8 RC with a changed query API, and Better Auth's Prisma adapter doesn't support Prisma 8.

## Consequences
SQL-first queries (good practice for later AI features); slightly more manual relation handling than Prisma.
