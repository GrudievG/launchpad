# TRIAGE — Triage assistant (optional)
Status: draft · Slice: M5 (optional) · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: —
Sources: prd §9 · project-brief §4, §6

## Goal
Suggest tags, priority and reply drafts for incoming posts; a human always decides and sends.

## Rough scope
- Suggestions shown in the INBOX post detail; accept/edit/dismiss.
- Reply drafts become official replies only after a member sends them.
- `ai_usage` logging, cost limits, evals.

## Dependencies
INBOX, COMMENT (official reply), tags, LLM provider.

## Open questions
- "Priority" is not a field in the data model — new column or only a suggestion text?
- Are suggestions computed on post creation (job) or on demand (button)?
- Do suggestions learn from past accept/dismiss decisions?
- Cost control per org.
