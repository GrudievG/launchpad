# VOTE — Voting
Status: ready · Slice: M1.2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0006](../adr/0006-upstash-redis-for-rate-limiting.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §1, §2.3, §2.4, §2.6, §3 · prd §4, §7 · data-model (votes, posts, post_subscriptions, end_user_profiles, key decisions 2–3) · kickoff "Confirmed on 2026-12-03"

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; they are listed in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md) and need confirmation. Items tagged **[default]** are m1-scope defaults that may change during implementation.

## Problem / user story
As an end user, I want to upvote ideas with one click (and take my vote back) so that the team sees what customers want most and I hear back when it moves.
As a workspace member, I want vote counts that are exact and fast to sort so that triage reflects real demand.

## Scope
In: toggle vote / unvote on a post, optimistic UI with rollback, denormalized `vote_count`, author auto-vote (behaviour defined here, triggered by POST), subscription side effects of voting, voting restrictions (status, ban, moderation state), vote rate limit, `recount` repair script.
Out: MRR-weighted ranking (COMPANY/INBOX — computed at query time from unweighted votes) · moving votes on merge (MERGE) · anonymizing votes on account deletion (DELETE) · showing who voted (INBOX) · notification emails (NOTIFY) · Trending sort.

## Acceptance criteria
- VOTE-AC-01 Given a signed-in, non-banned end user and a published post they have not voted on whose status allows voting, When they click the vote button, Then a `votes` row is created and `posts.vote_count` is incremented in the same transaction, and the UI shows "voted" and the new count immediately (`useOptimistic`).
- VOTE-AC-02 Given the user has voted on the post, When they click the vote button again, Then their `votes` row is deleted and `vote_count` is decremented in the same transaction, and the UI updates immediately.
- VOTE-AC-03 Given an optimistic vote or unvote, When the server action fails (any reason, incl. rate limit, rejection or network), Then the UI rolls back to the server state and shows an error toast.
- VOTE-AC-04 Given a post is created (POST), Then the author's vote is created in the same transaction and the post starts with `vote_count = 1`.
- VOTE-AC-05 Given a user votes on a post, Then they are subscribed to it (`post_subscriptions` row exists; insert is idempotent).
- VOTE-AC-06 Given a user unvotes, Then their subscription is removed unless they have commented on that post. **[author who unvotes own post — OQ-12]**
- VOTE-AC-07 Given a signed-in user's first vote in an org, Then an `end_user_profiles` row for (org, user) is created lazily in the same transaction.
- VOTE-AC-08 Given any viewer of the board or post page, Then the displayed count equals `posts.vote_count`, which includes anonymized votes; votes are stored unweighted.
- VOTE-AC-09 Given a keyboard user, Then the vote button is focusable, toggles with Enter/Space, has a visible focus state, an accessible label (e.g. "Upvote <title>, 12 votes") and `aria-pressed` reflecting the vote state.
- VOTE-AC-10 Given a signed-out visitor, When they click vote, Then they are sent to sign-in and returned to the same page afterwards (AUTH-AC-06); no vote exists before sign-in. **[auto-apply the vote after sign-in? — OQ-09]**
- VOTE-AC-11 Given `vote_count` has drifted from the `votes` table, When the `recount` repair script runs, Then every post's `vote_count` equals `count(*)` of its `votes` rows (incl. `user_id IS NULL`); the script is idempotent and scoped per org. **[schedule — OQ-13]**
- VOTE-AC-12 Given the board sorted by Top, Then posts are ordered by `vote_count` desc using the denormalized column (no per-request counting).

## Edge cases
- VOTE-EC-01 Double click / concurrent requests from the same user → DB unique constraint `(post_id, user_id)` + upsert (`ON CONFLICT DO NOTHING`); `vote_count` is only incremented when a row was actually inserted; never double-counted.
- VOTE-EC-02 Concurrent unvotes / unvote with no existing vote → no-op; `vote_count` is only decremented when a row was actually deleted; never negative.
- VOTE-EC-03 Anonymized votes (`user_id IS NULL`, deleted accounts) still count in `vote_count`; they have no profile/company and add $0 to MRR weighting. NULLs are distinct, so they never collide with the unique constraint.
- VOTE-EC-04 Post status Closed, Shipped or merged → vote button disabled with a reason; the server action rejects the vote; existing votes stay and keep counting **[default]**. **[can users unvote on these posts? — OQ-10]**
- VOTE-EC-05 Banned end user (banned in this org) → cannot vote; server action rejects; their existing votes stay and count **[default]**. **[can they unvote? — OQ-11]**
- VOTE-EC-06 Rate limit per user on vote + unvote actions (e.g. 30/min) → over the limit the action is rejected and the optimistic state rolls back (AC-03). **[exact limit; Redis down: fail open or closed — OQ-14]**
- VOTE-EC-07 Post is pending or hidden → vote action returns not-found for everyone except as below; no vote created. The author's own auto-vote (AC-04) exists from creation. **[can the author toggle on their own pending post? proposed: no — OQ-15]**
- VOTE-EC-08 Post `public_id` belongs to another org than the URL's org → not found (404); composite FK `(post_id, organization_id)` rejects a cross-org vote even if app code is wrong.
- VOTE-EC-09 Post's status changes to Closed/Shipped/merged while an optimistic vote is in flight → server rejects, UI rolls back with a toast explaining voting is closed.
- VOTE-EC-10 User removed their subscription via the unsubscribe link and later votes (again) on the same post → **[re-subscribe or not — OQ-16]**
- VOTE-EC-11 Demo org → voting works normally (not an outbound or destructive action); changes are wiped by the nightly reset.
- VOTE-EC-12 Workspace member (Member/Admin/Owner of this org) votes on their own org's board → **[allowed? counted? profile created? — OQ-17]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| See vote counts | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Vote | ✗ → sign-in (AC-10) | ✓ | ✗ | OQ-17 | OQ-17 | OQ-17 |
| Unvote | ✗ | ✓ | OQ-11 | OQ-17 | OQ-17 | OQ-17 |
| Run `recount` | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (ops script / job only) |
Every check runs server-side in the Server Action: auth → org resolved from slug → post belongs to org and is published → not banned → status allows voting → rate limit → zod validation → `src/server/votes`.

## Data
- Write: `votes` (insert/delete) · `posts.vote_count` (same transaction) · `post_subscriptions` (insert on vote, conditional delete on unvote) · `end_user_profiles` (lazy insert).
- Read: `posts` (organization_id, status, moderation_state), `comments` (did the user comment — AC-06), `end_user_profiles.banned_at`.
- Constraints: `votes` unique `(post_id, user_id)`; composite FK `(post_id, organization_id) → posts(id, organization_id)`; `votes.user_id` ON DELETE SET NULL.
- Migrations: `votes` table and `posts.vote_count` are part of the M1.2 schema migration (data-model). No other schema change.

## UI states
- Default: arrow + count; voted: filled/highlighted, `aria-pressed=true`.
- Optimistic: count and state change instantly; no spinner.
- Error: rollback + toast ("Couldn't save your vote" / "Too many votes, slow down" / "Voting is closed for this post").
- Disabled: Closed, Shipped, merged (EC-04), banned (EC-05) — disabled with a tooltip/label giving the reason.
- Signed out: button enabled; click → sign-in (AC-10).
- Design: not yet designed (UI design session before M1.2, kickoff §9).

## Notifications / jobs / rate limits
- No emails sent by voting. Voting changes the audience of later NOTIFY emails via `post_subscriptions`.
- Rate limit: per user, vote + unvote (Upstash) — OQ-14.
- Job: `recount` repair (script, optionally scheduled) — OQ-13.

## Open questions
OQ-09 … OQ-17 in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md#vote).
