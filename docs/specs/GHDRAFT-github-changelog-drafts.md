# GHDRAFT — GitHub changelog drafts
Status: draft · Slice: M4 (drop first if short on time) · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: prd §9 · project-brief §4, §6 · data-model "Added in later milestones" (github_installations, changelog_drafts)

## Goal
When a pull request is merged in a connected GitHub repo, a draft changelog entry is generated (title, body, suggested linked posts) for an admin to edit and publish.

## Rough scope
- GitHub App installation per org (`github_installations`), webhook route handler with signature verification.
- Queue + LLM job generating `changelog_drafts`, idempotent on PR id.
- Draft appears in the CHANGELOG editor; publishing follows CHANGELOG rules (human approval before anything is sent).

## Dependencies
CHANGELOG, NOTIFY, DUP (for suggesting linked posts), LLM provider.

## Open questions
- Which PRs trigger a draft (all merges to default branch? label filter?).
- One draft per PR or batching several PRs into one entry?
- Private repo code/diff sent to an LLM — what exactly is sent (title/description only?).
- Uninstall / repo removal handling; multiple repos per org.
- Who can connect GitHub (Admin/Owner)?
