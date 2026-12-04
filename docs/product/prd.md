# Launchpad — PRD v0.2

Status: product decisions confirmed 2026-12-03. Details live in companion docs — they win if anything here is shorter:
m1-scope.md (features, acceptance criteria, edge cases) · data-model.md · ../adr/README.md · claude-code-kickoff.md.
Time budget: ~20 h/week → M1 in ~4 weeks (4 slices), then duplicate check.

## 1. Users and roles
- **Workspace members** (the team owning a board): Owner (members, org deletion, all settings), Admin (settings, moderation, all content), Member (triage: status, replies, merge, tags). At least one Owner always.
- **End users** (the team's customers): post, vote, comment.
- One global account per person; workspace membership and end-user profile are per org (bans, company link, email preference per org).
- Auth for everyone: email magic link, GitHub, Google. Same verified email = same account.

## 2. Tenancy
- Self-serve sign-up creates an org (creator = Owner) and its default board.
- Seeded demo org "Acme Notes" + one-click demo login; shared, writable, reset nightly; outbound and destructive actions blocked.
- Shared tables with `organization_id` everywhere + composite FKs (ADR-0009). Path-based routing `/{orgSlug}`; slug immutable in M1. Subdomains = stretch, custom domains = out.

## 3. Boards
Several boards per org in the data model; M1 UI ships one default board.

## 4. Posting, voting, comments
- All actions require an identified end user; no guest/anonymous actions. Draft kept in localStorage before login and submitted after.
- Author auto-votes. One vote per user per post, unvote allowed, optimistic UI. Votes stored unweighted; MRR-weighted ranking computed at query time.
- Comments flat; official member reply pinned.
- Fixed statuses: Open, Under review, Planned, In progress, Shipped, Closed (+ internal merged). Roadmap = Planned / In progress / Shipped. Every status change stored in history.
- Merge: votes and subscribers move to target (deduped), source becomes read-only and redirects.

## 5. Moderation (pre-publish)
Rules layer (rate limits, length, links, per-org blocklist, new-account-with-links → review) + OpenAI `omni-moderation-latest` classifier (verify terms). Flagged → pending (author sees "Under review"), never auto-deleted; API failure → pending + background re-check (fail closed). Checks every create and edit of posts, comments, display names. Org setting: off / auto / approve every post. See ADR-0007.

## 6. Customer attributes
Admin-managed companies (name, domains, plan, MRR in cents, `source`). End users auto-link by email domain (free-mail never), manual links win. Later milestone: signed identify via SSO redirect (per-org secret, short-lived JWT, replay protection).

## 7. Notifications
Subscribers = author, voters, commenters (unvote removes subscription unless the user commented). Emails: status change (debounced ~5 min), official reply, changelog published (one email per user per entry). One-click unsubscribe; per-org preference all/none. All emails sent from background jobs with idempotency.

## 8. Account and org deletion
Account deletion anonymizes: content stays as "Deleted user", votes kept without user (count stays, no MRR weight) — ADR-0008. Org deletion: Owner only, hard delete in background job.

## 9. Milestones
- **M1** (no AI except moderation API): M1.1 Skeleton · M1.2 Public board · M1.3 Admin · M1.4 Ship loop. Out of M1: private boards, multiple boards in UI, custom statuses, threaded comments, digests, subdomains, custom domains, attachments, signed identify, unmerge, billing.
- **M2** duplicate check (embeddings + pgvector, ADR-0010), then Ask your data.
- **M3** import + review queue. **M4** GitHub changelog drafts (drop first if short on time). **M5** optional triage assistant, MCP server. Signed identify: slot TBD.

## 10. Engineering principles
Modular monolith on Vercel (ADR-0001) · every Server Action re-checks auth and role · third-party UI only through own primitives, external services only through adapters · agent skills installed at project level and committed · tests written with code · each slice ends deployed.

## 11. Still open (decide when reached)
LLM provider, embedding model and monthly AI budget (M2) · file storage provider (M3) · Ask-your-data safety design (M2) · UI design for M1.2 and M1.3.
