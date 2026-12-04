# DUP — Duplicate check
Status: draft · Slice: M2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0010](../adr/0010-duplicate-detection-with-embeddings-pgvector.md) (Proposed)
Sources: prd §9 · project-brief §4 · ADR-0010 · data-model "Added in later milestones"

## Goal
While an end user types a new idea, suggest similar existing posts ("same as dark mode?") so that they vote instead of creating a duplicate, and help members find merge candidates.

## Rough scope
- One embedding per post (`posts.embedding vector(N)` + HNSW index), computed in a background job on create/edit.
- Similar-posts query filtered by org and status/moderation state, shown under the title field while typing.
- Optional LLM confirmation for the top-3 candidates when a member merges (ADR-0010).
- `ai_usage` logging, per-org/per-user cost limits, hard monthly spend limit.
- Eval set in CI (fixed pairs: duplicate / not duplicate).

## Dependencies
POST, MERGE, MOD (only published posts are suggested), ADR-0010 acceptance, LLM/embedding provider decision.

## Open questions
- Embedding provider and model, dimensions; monthly budget (prd §11).
- Which posts are candidates: only published? merged excluded? Closed/Shipped included (useful: "already shipped")?
- Similarity threshold and how it is tuned; how many suggestions.
- Debounce/rate limit of the as-you-type query; does the visitor need to be signed in (cost)?
- Backfill job for existing posts; re-embedding on edit.
- Does a suggestion ever block submission? (Assumed no.)
- Privacy: post text sent to a third-party provider — disclose in privacy page.
