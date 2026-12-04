# ADR-0008: Account deletion anonymizes instead of erasing

Status: Accepted · Date: 2026-12-03

## Decision
On account deletion: posts/comments keep content with author set to NULL ("Deleted user"); votes kept with `user_id = NULL` (count stays, no company → $0 MRR weight); sessions, memberships, profiles, subscriptions deleted.

## Alternatives
Delete votes (simpler, but counts shift and the demand signal is lost).

## Consequences
Postgres treats NULLs as distinct in unique constraints → anonymized votes are outside the one-vote rule (acceptable). Not legal advice; anonymized data is generally outside GDPR scope if it can't be re-linked.
