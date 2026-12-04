# ADR-0010: Duplicate detection with embeddings + pgvector

Status: Proposed (M2) · Date: 2026-12-03

## Decision
One embedding vector per post stored in Postgres (pgvector, HNSW index). Similar posts = one SQL query filtered by org/status. Optional LLM confirmation only for top-3 candidates when merging.

## Alternatives
Pure LLM comparison (slow, costly, breaks past ~100 posts); separate vector DB such as Upstash Vector (sync problems, can't filter in the same query).

## Consequences
Embedding model and provider chosen in M2 with a hard monthly spend limit.
