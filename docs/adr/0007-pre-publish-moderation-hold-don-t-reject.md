# ADR-0007: Pre-publish moderation: hold, don't reject; fail closed

Status: Accepted · Date: 2026-12-03

## Decision
Deterministic checks + OpenAI `omni-moderation-latest` (verify terms of use). Flagged or check-failed content → `pending`; background job retries; humans approve/hide. Every check stored in `moderation_checks`.

## Consequences
Some legit posts wait for review (false positives); no harmful content published when the API is down. See PRD §5.
