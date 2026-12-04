# ASK — Ask your data
Status: draft · Slice: M2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: —
Sources: prd §9, §11 · project-brief §4 · data-model "Added in later milestones" (read-only role, views, ai_usage, post_status_changes rationale)

## Goal
A workspace member asks a question in plain language ("what do our top-10 MRR customers want most?", "average time from Planned to Shipped") and gets a streamed answer with a chart, computed from the org's own data.

## Rough scope
- Text-to-SQL (or tool-based queries) against a read-only DB role and org-scoped views; schema allowlist, query timeout, row limit.
- Streamed answer + chart (AI SDK, AI Elements via primitives).
- Prompt-injection defense: post/comment text is untrusted data.
- `ai_usage` logging, per-user token/cost limits, telemetry/tracing, model fallback.
- Eval suite in CI with fixed questions and expected results.

## Dependencies
INBOX, COMPANY, VOTE data; `post_status_changes`; LLM provider decision; safety design (prd §11).

## Open questions
- Safety design (prd §11): how is org scoping enforced at DB level for generated SQL (RLS vs per-org views vs parameterized tools only)?
- Which roles may use it (Member? Admin only?) and per-user budget.
- Is the question/answer history stored? Shareable?
- Chart types supported; what happens when the answer is not chartable.
- Provider/model, monthly budget, fallback model.
- Is it available in the demo org (cost/abuse)?
