# IMPORT — Import feedback and review queue
Status: draft · Slice: M3 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: prd §9, §11 · project-brief §3, §4 · data-model "Added in later milestones" (import_jobs, import_items)

## Goal
An admin uploads a file (CSV, PDF, support-tool export); a background job extracts proposed feedback items; a human approves, edits, merges into existing posts or rejects each item in a review queue. Nothing is published without approval.

## Rough scope
- Presigned direct upload to file storage; `import_jobs` (file key, status, counts), `import_items` (proposed title/body, matched_post_id, decision).
- Extraction job with structured output; dedupe against existing posts (DUP).
- Review queue UI: approve as new post / attach as vote or comment to existing post / reject.
- Untrusted file content (prompt injection), file size/type limits, virus/malware considerations.

## Dependencies
POST, MERGE, DUP, MOD, file storage decision (prd §11), LLM provider.

## Open questions
- Storage provider (R2 vs others) and retention of uploaded files.
- Supported formats in the first version; max size; PII in exports.
- Who is the author of an imported post (the org? a placeholder end user? the original customer email → create profile?) and do imported items carry votes?
- Do imported posts go through moderation and notifications?
- `data_source = import` for companies: are companies imported too?
- Wait-for-approval mechanics (Inngest waitForEvent) and job expiry.
