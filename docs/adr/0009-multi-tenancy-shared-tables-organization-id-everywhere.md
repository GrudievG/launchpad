# ADR-0009: Multi-tenancy: shared tables, `organization_id` everywhere, path-based routing

Status: Accepted · Date: 2026-12-03

## Decision
All tenant tables carry `organization_id` (including child tables like votes and comments). Composite foreign keys `(id, organization_id)` stop cross-tenant references. Routing `/{orgSlug}`; slug immutable in M1. RLS considered later as a safety net.

## Alternatives
Schema-per-tenant or DB-per-tenant (overkill); subdomains (stretch goal).

## Consequences
Every query must filter by org — enforced via a small data-access helper and tests.
