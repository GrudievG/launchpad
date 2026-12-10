#!/usr/bin/env bash
# CI + local migration check. Needs DATABASE_URL pointing at an EMPTY database.
#   1. apply every committed migration to the empty DB
#   2. regenerate: any drift between schema and drizzle/ shows up as a diff
#   3. drizzle-kit check (migration history consistency)
# drizzle-kit generate is non-interactive here: it only prompts on ambiguous
# renames, which an unchanged schema never produces; stdin is closed
# (</dev/null) so an unexpected prompt fails instead of hanging.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL must point at an empty database}"

pnpm db:migrate
pnpm db:generate </dev/null

if [ -n "$(git status --porcelain -- drizzle/)" ]; then
  echo "check-migrations: schema changed without a committed migration:" >&2
  git status --porcelain -- drizzle/ >&2
  git diff -- drizzle/ >&2 || true
  exit 1
fi

pnpm exec drizzle-kit check
echo "check-migrations: OK"
