# ADR-0006: Upstash Redis for rate limiting

Status: Accepted · Date: 2026-12-03

## Context
Rate limits for auth, posting, voting, commenting, AI endpoints; serverless can't keep TCP connection pools.

## Decision
Upstash Redis (HTTP-based) + `@upstash/ratelimit`.

## Alternatives
Self-hosted Redis (needs a VM, exposure, ops — defeats serverless); Postgres-based counters (extra DB load). Self-hosted Redis is practiced in Matchday (Docker Compose).

## Consequences
If Redis is unavailable, rate limiter fails open for reads, fails closed for auth endpoints.
