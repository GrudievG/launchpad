# MCP — MCP server (optional)
Status: draft · Slice: M5 (optional) · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: —
Sources: prd §9 · project-brief §4, §6

## Goal
Expose an org's board as MCP tools (search posts, read a post with votes, list roadmap, maybe change status) so that any agent can query or act on it.

## Rough scope
- Remote MCP endpoint (route handler) with per-org auth.
- Read tools first; write tools (status change, reply draft) behind explicit permission.
- Same tenant scoping and role checks as Server Actions.

## Dependencies
INBOX, POST, ROADMAP, MEMBER (roles), AUTH.

## Open questions
- Auth model: OAuth for MCP, per-org API tokens, or both? Token storage and rotation (new table — data-model change).
- Which tools are read-only vs write; is write in scope at all?
- Rate limits and audit logging for agent calls.
- Public (end-user) tools vs member-only tools.
