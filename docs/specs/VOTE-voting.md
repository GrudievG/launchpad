# VOTE — Voting
Status: in-progress · Slice: M1.2 · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) · plan [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) · PR(s) [#13](https://github.com/GrudievG/launchpad/pull/13) · UI: [m1.2-public-board-ui](../design/m1.2-public-board-ui.md) · related ADRs: [ADR-0006](../adr/0006-upstash-redis-for-rate-limiting.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §1, §2.3, §2.4, §2.6, §3 · prd §4, §7 · data-model (votes, posts, post_subscriptions, end_user_profiles, key decisions 2–3) · kickoff "Confirmed on 2026-12-03"

Items tagged **[decided — OQ-xx]** were settled in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md) (2026-12-20). Items tagged **[default]** are m1-scope defaults. Items marked **Deferred (M1.x)** are not built in M1.2 and need no M1.2 test.

## Problem / user story
As an end user, I want to upvote ideas with one click (and take my vote back) so that the team sees what customers want most and I hear back when it moves.
As a workspace member, I want vote counts that are exact and fast to sort so that triage reflects real demand.

## Scope
In: toggle vote / unvote on a post, optimistic UI with rollback, denormalized `vote_count`, author auto-vote (behaviour defined here, triggered by POST), subscription side effects of voting, voting restrictions (status, ban, moderation state), vote rate limit, `recount` repair script (CLI).
Out: MRR-weighted ranking (COMPANY/INBOX — computed at query time from unweighted votes) · moving votes on merge (MERGE) · anonymizing votes on account deletion (DELETE) · showing who voted (INBOX) · notification emails (NOTIFY) · Trending sort · auto-applying a vote clicked while signed out (OQ-09) · scheduled `recount` (M1.4).

## Acceptance criteria
- VOTE-AC-01 Given a signed-in, non-banned user and a published post they have not voted on whose status allows voting, When they click the vote button, Then a `votes` row is created and `posts.vote_count` is incremented in the same transaction, and the UI shows "voted" and the new count immediately (`useOptimistic`).
- VOTE-AC-02 Given the user has voted on the post, When they click the vote button again, Then their `votes` row is deleted and `vote_count` is decremented in the same transaction, and the UI updates immediately.
- VOTE-AC-03 Given an optimistic vote or unvote, When the server action fails (any reason, incl. rate limit, rejection or network), Then the UI rolls back to the server state and shows an error toast.
- VOTE-AC-04 Given a post is created (POST), Then the author's vote is created in the same transaction and the post starts with `vote_count = 1`.
- VOTE-AC-05 Given a user votes on a post, Then they are subscribed to it (`post_subscriptions` row exists; insert is idempotent).
- VOTE-AC-06 Given a user unvotes, Then their subscription is removed unless they have commented on that post or are its author (the author may unvote and stays subscribed). **[decided — OQ-12]**
- VOTE-AC-07 Given a signed-in user's first vote in an org, Then an `end_user_profiles` row for (org, user) is created lazily in the same transaction.
- VOTE-AC-08 Given any viewer of the board or post page, Then the displayed count equals `posts.vote_count`, which includes anonymized votes; votes are stored unweighted.
- VOTE-AC-09 Given a keyboard user, Then the vote button is focusable, toggles with Enter/Space, has a visible focus state, an accessible label (e.g. "Upvote <title>, 12 votes") and `aria-pressed` reflecting the vote state.
- VOTE-AC-10 Given a signed-out visitor, When they click vote, Then they are sent to sign-in and returned to the same page afterwards (AUTH-AC-06); no vote exists before sign-in and none is applied automatically on return — the user clicks again. **[decided — OQ-09]**
- VOTE-AC-11 Given `vote_count` has drifted from the `votes` table, When the `recount` repair script runs (`pnpm` CLI script), Then every post's `vote_count` equals `count(*)` of its `votes` rows (incl. `user_id IS NULL`); the script is idempotent and scoped per org. **Deferred (M1.4):** a nightly Inngest cron running it after the demo reset. **[decided — OQ-13]**
- VOTE-AC-12 Given the board sorted by Top, Then posts are ordered by `vote_count` desc using the denormalized column (no per-request counting).

## Edge cases
- VOTE-EC-01 Double click / concurrent requests from the same user → DB unique constraint `(post_id, user_id)` + upsert (`ON CONFLICT DO NOTHING`); `vote_count` is only incremented when a row was actually inserted; never double-counted.
- VOTE-EC-02 Concurrent unvotes / unvote with no existing vote → no-op; `vote_count` is only decremented when a row was actually deleted; never negative.
- VOTE-EC-03 Anonymized votes (`user_id IS NULL`, deleted accounts) still count in `vote_count`; they have no profile/company and add $0 to MRR weighting. NULLs are distinct, so they never collide with the unique constraint.
- VOTE-EC-04 Post status Closed, Shipped or merged → vote button disabled with a lock icon and the reason "Voting is closed for this idea"; the server action rejects both vote and unvote; existing votes stay and keep counting **[default; decided — OQ-10]**.
- VOTE-EC-05 Banned end user (banned in this org) → cannot vote or unvote; server action rejects; button disabled with "You can't vote on this board"; their existing votes stay and count **[default; decided — OQ-11]**.
- VOTE-EC-06 Rate limit: 30 vote + unvote actions per user per minute → over the limit the action is rejected and the optimistic state rolls back (AC-03) with "Too many votes, slow down". If the limiter is unavailable (Upstash error or 2 s timeout) the action fails open: the error goes to Sentry and the vote is processed. **[decided — OQ-14]**
- VOTE-EC-07 Post is pending or hidden → nobody can vote or unvote (author and members included); the vote action returns not-found for anyone who can't see the post and rejects for those who can; the button shows "Voting opens once approved". The author's own auto-vote (AC-04) exists from creation. **[decided — OQ-15]**
- VOTE-EC-08 Post `public_id` belongs to another org than the URL's org → not found (404); composite FK `(post_id, organization_id)` rejects a cross-org vote even if app code is wrong.
- VOTE-EC-09 Post's status changes to Closed/Shipped/merged while an optimistic vote is in flight → server rejects, UI rolls back with a toast explaining voting is closed.
- VOTE-EC-10 User removed their subscription via the unsubscribe link and later votes (again) on the same post → subscribed again (a new explicit action is a fresh signal); the per-org "none" preference still wins (NOTIFY, M1.4). **[decided — OQ-16]**
- VOTE-EC-11 Demo org → voting works normally (not an outbound or destructive action); changes are wiped by the nightly reset.
- VOTE-EC-12 Workspace member (Member/Admin/Owner of this org) votes on their own org's board → allowed and counted like any vote; an `end_user_profiles` row is created lazily. **[decided — OQ-17]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| See vote counts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Vote | ✗ → sign-in (AC-10) | ✓ | ✗ | ✓ | ✓ | ✓ |
| Unvote | ✗ | ✓ | ✗ | ✓ | ✓ | ✓ |
| Run `recount` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (ops script / job only) |
Every check runs server-side in the Server Action: auth → org resolved from slug → post belongs to org and is published → not banned → status allows voting → rate limit → zod validation → `src/server/votes`.

## Data
- Write: `votes` (insert/delete) · `posts.vote_count` (same transaction) · `post_subscriptions` (insert on vote, conditional delete on unvote) · `end_user_profiles` (lazy insert).
- Read: `posts` (organization_id, status, moderation_state, author_id), `comments` (did the user comment — AC-06), `end_user_profiles.banned_at`.
- Constraints: `votes` unique `(post_id, user_id)`; composite FK `(post_id, organization_id) → posts(id, organization_id)`; `votes.user_id` ON DELETE SET NULL.
- Migrations: `votes` table and `posts.vote_count` are part of the M1.2 schema migration (data-model). No other schema change.

## UI states
Layout, copy and motion: [docs/design/m1.2-public-board-ui.md](../design/m1.2-public-board-ui.md) and DESIGN.md §6.
- Default: arrow + count; voted: filled, `aria-pressed=true`.
- Optimistic: count and state change instantly; no spinner.
- Error: rollback + toast ("Couldn't save your vote" / "Too many votes, slow down" / "Voting is closed for this idea").
- Disabled: Closed, Shipped, merged (EC-04), banned (EC-05), awaiting approval (EC-07) — with a tooltip giving the reason.
- Signed out: button enabled; click → sign-in, then back to the page (AC-10).

## Notifications / jobs / rate limits
- No emails sent by voting. Voting changes the audience of later NOTIFY emails via `post_subscriptions`.
- Rate limit: 30 vote + unvote per user per minute, fail open (EC-06).
- `recount`: CLI script in M1.2; nightly cron in M1.4 (AC-11).

## Open questions
None open. Decided: OQ-09 … OQ-17.
