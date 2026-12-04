# ADR-0002: Better Auth for authentication and organizations

Status: Accepted · Date: 2026-12-03

## Context
Need magic link, GitHub, Google; orgs with Owner/Admin/Member; invitations; data in our own Postgres.

## Decision
Better Auth with Drizzle adapter, magic-link plugin, GitHub + Google providers, organization plugin (roles owner/admin/member).

## Alternatives
Auth.js — now maintained by the Better Auth team, security fixes only; new projects pointed to Better Auth. Clerk — fastest setup, but users live with the vendor, less learning, lock-in. Supabase Auth — orgs/roles not built in, ties code to Supabase. Passport.js — Express middleware, doesn't fit App Router, covers only authentication (no sessions, magic link, orgs); kept for the NestJS project (Matchday).

## Consequences
~1 day of setup. Org plugin "members" are workspace members only; end users are plain `user` rows plus our `end_user_profiles` table. Auth checked in every Server Action, not only in `proxy.ts`. Better Auth team joined Vercel (July 2026); library remains MIT.
