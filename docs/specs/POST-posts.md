# POST — Posts and the public board
Status: in-progress · Slice: M1.2 · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) · plan [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) · PR(s) [#13](https://github.com/GrudievG/launchpad/pull/13) · UI: [m1.2-public-board-ui](../design/m1.2-public-board-ui.md) · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md), [ADR-0013](../adr/0013-moderation-classifier-may-run-in-the-request.md)
Sources: m1-scope §0, §1, §2.3, §3 · prd §3, §4, §7 · data-model (posts, boards, end_user_profiles, post_subscriptions)

Items tagged **[decided — OQ-xx]** were settled in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md) (2026-12-20); **[default]** = m1-scope default. Items marked **Deferred (M1.x)** are not built in M1.2 and need no M1.2 test.

## Problem / user story
As an end user, I want to post an idea (even if I start typing before signing in) and see the board of ideas so that I can ask for what I need and see what others asked for.
As a visitor, I want to read the board and individual posts without an account so that I can find existing ideas first.

## Scope
In: public board (default board) with sort, status filter and "Load more" pagination, post page, create post, draft in localStorage + auto-submit after sign-in, idempotent submit, display name asked once, author edit/delete, Markdown rendering with sanitization, pending/hidden visibility, SEO basics (indexable public pages, `noindex` for pending), lazy end-user profile, author subscription, posting rate limit.
Out: voting (VOTE — except triggering the author auto-vote) · comments (COMMENT) · moderation pipeline internals (MOD) · approve/hide/unhide UI and the members' "Awaiting approval" board filter (M1.3, OQ-83) · merge redirect (MERGE) · admin hide/status (INBOX) · public status-change notes (M1.3, OQ-33) · OG images (M1.4 polish, tracked in this spec as AC-11 but built in M1.4) · Trending sort, attachments, multiple boards UI, private boards.

## Acceptance criteria
- POST-AC-01 Given any visitor, When they open `/{orgSlug}`, Then they see published posts of the default board (title, short body, status, vote count, comment count), never pending/hidden/merged ones.
- POST-AC-02 Given the board, When the visitor picks sort Top or New, Then posts are ordered by `vote_count` desc or `created_at` desc; ties are broken by `created_at` desc, then `id` desc. The default sort is Top. The list loads 20 posts per page with cursor pagination and a "Load more" button. **[decided — OQ-31]**
- POST-AC-03 Given the board, When the visitor filters by a status, Then only published posts in that status are listed. The default filter is "All except Closed" (Shipped visible); "All statuses" is also offered. **[decided — OQ-31]**
- POST-AC-04 Given a signed-in end user, When they submit a valid title and body, Then in one transaction: a post with a new `public_id` is created on the default board with `status = open`, the author's vote is added (VOTE-AC-04), the author is subscribed, the end-user profile is created lazily, and moderation decides `moderation_state` (MOD).
- POST-AC-05 Given a signed-out visitor typing an idea, Then the draft is kept in localStorage under a key that includes the org slug; When they submit, Then they are sent to sign-in and, on return (AUTH-AC-06), the draft is submitted automatically with its idempotency key and then cleared.
- POST-AC-06 Given a published post, When anyone opens `/{orgSlug}/p/{public_id}`, Then they see title, Markdown-rendered body, status, vote count/button, comments, author display name (or "Deleted user", or "Anonymous user" while the name is held — MOD-AC-12), created date. **Deferred (M1.3):** public status-change notes as a small status timeline on the post page. **[decided — OQ-33]**
- POST-AC-07 Given the author of an editable post (AC-08 rule; a held post is editable too), When they edit title/body, Then the post is updated and re-moderated (MOD-AC-01).
- POST-AC-08 Given a post whose status is not Open or that has an official reply, Then the author can no longer edit it **[default]**.
- POST-AC-09 Given the author is the only voter on their post, When they delete it, Then in one transaction the post is hard-deleted, cascading its vote, subscriptions and status history, and its `moderation_checks` rows are deleted; the post disappears from the board and its URL returns 404 **[default; decided — OQ-30]**.
- POST-AC-10 Given published board, post, pages, Then they are indexable with title and meta description; pending/hidden posts and admin pages carry `noindex`.
- POST-AC-11 (M1.4) Given a published post page, Then it has an OG image with the post title and org name.
- POST-AC-12 Given a signed-in user whose `user.name` is empty, When they open the composer, Then it shows a required "Your name on the board" field (helper: shown on your ideas and comments in every board, never your email); When they submit, Then the name is validated (non-empty after trim), saved to `user.name` (global) and moderated per org (MOD-AC-12) in the same request as the post. Users whose name is set (incl. OAuth names) don't see the field. The email or its local part is never shown as a name. **[decided — OQ-84]**

## Edge cases
- POST-EC-01 Double submit (double click, retry after network error, auto-submit racing a manual submit) → same idempotency key per draft; `unique (author_id, idempotency_key)` → exactly one post; the retry returns the existing post.
- POST-EC-02 Title shorter than 3 or longer than 120 chars after trim → rejected ("Use at least 3 characters."); body is optional; body > 5,000 chars → rejected ("Shorten the details to 5,000 characters."). All checked server-side (zod) **[default limits; decided — OQ-32]**.
- POST-EC-03 Body containing raw HTML, `<script>`, `javascript:` links → rendered as sanitized Markdown; no raw HTML executes (XSS test).
- POST-EC-04 Pending or hidden post → 404 for everyone except the author and workspace members; `noindex`; the author sees it with an "Awaiting approval" (or "Hidden") banner. **[decided — OQ-19]**
- POST-EC-05 Draft saved for org A never appears on org B's board (localStorage key by org slug).
- POST-EC-06 Author tries to delete a post that has other voters → rejected; only admins can hide it **[default]** (hiding ships in M1.3).
- POST-EC-07 Banned end user submits a post (including an auto-submitted draft) → rejected with "You can't post on the {org} board. Your draft stays in this browser."; draft kept locally. **[decided — OQ-29]**
- POST-EC-08 Posting rate limit (5 per user per hour; creating and editing a post share one per-user bucket, so each edit counts as a post) exceeded → rejected with "You're posting too fast…"; draft or edit text kept. **[decided — OQ-34; edits share the bucket — 2026-12-21]**
- POST-EC-09 Visitor starts a draft in browser A but opens the magic link in browser B → B has no draft; user lands on the board signed in; A still holds the draft and auto-submits once A is signed in. **[decided — OQ-35]**
- POST-EC-10 `public_id` of another org's post under this org's slug → 404 (ORG-EC-06).
- POST-EC-11 Author account deleted → post stays, author shown as "Deleted user"; nobody can edit or delete it as author.
- POST-EC-12 Merged post URL → redirect to target (MERGE-AC-02). Note (M1.2): the merged URL redirects via `permanentRedirect` in the page loader, which is a meta-refresh (status 200) while the page streams; a true HTTP 308 at the proxy/route level is planned for M1.3 when merges ship ([OQ-88](OPEN-QUESTIONS.md)).
- POST-EC-13 Moderation decides pending on an auto-submitted draft → author sees the post page with the "Awaiting approval" banner, not an error.
- POST-EC-14 Edit submitted after an admin changed the status (race) → server re-checks the edit lock and rejects.
- POST-EC-15 Rate limiter unavailable (Upstash error or 2 s timeout) → posting and editing fail open: the error is reported to Sentry and the post is created or updated (moderation still runs). **[decided — OQ-34]**
- POST-EC-16 Banned author edits or deletes their own post → rejected. **[decided — OQ-29]**
- POST-EC-17 Workspace member (any role) opens a held post by URL → sees it with an "Awaiting approval" / "Hidden" panel and no moderation buttons in M1.2 (approve/hide ship in M1.3). **[decided — OQ-83]**
- POST-EC-19 Author tries to delete their post (even as the sole voter) after anyone else commented on it, official replies included → rejected ("Only the team can remove this idea now."); the author's own comments are deleted with the post. **[decided — Gleb 2026-12-20, extends OQ-30]**
- POST-EC-18 Auto-submitted draft for a user without a name → the composer opens with the draft and the name field instead of submitting; it submits after the name is entered. **[decided — OQ-84]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Read board / published post | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Read pending/hidden post | ✗ (404) | author only | author only | ✓ | ✓ | ✓ |
| Create post | ✗ → sign-in, draft kept | ✓ | ✗ | ✓ | ✓ | ✓ |
| Edit own post (while editable) | ✗ | author | ✗ | author | author | author |
| Delete own post (sole voter, no others' comments) | ✗ | author | ✗ | author | author | author |
| Hide any post (M1.3) | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
Members act as end users on their own board and get an end-user profile lazily (OQ-17). Moderation is Admin/Owner only (OQ-20). Bans block every write (OQ-29).

## Data
- Write: `posts` (title, body, status, moderation_state, public_id, idempotency_key, board_id), `votes` + `posts.vote_count` (author vote), `post_subscriptions`, `end_user_profiles` (lazy; `name_moderation_state`), `user.name` (AC-12), `moderation_checks` (via MOD; deleted with the post on author delete).
- Read: `boards` (default), `organization` (slug → id, moderation_mode), `comments` (official reply exists → edit lock).
- Constraints: `unique (author_id, idempotency_key)`; `posts.author_id` ON DELETE SET NULL; composite FK to boards; indexes per data-model.
- Migrations: `boards` (M1.1), `posts`, `votes`, `post_subscriptions`, `end_user_profiles`, enums `post_status`, `moderation_state` — M1.2 schema migration.

## UI states
Layout, copy and states: [docs/design/m1.2-public-board-ui.md](../design/m1.2-public-board-ui.md) (board, composer states, post page, board states).
Board: empty ("No ideas yet"), loading skeleton, filtered-empty ("No posts with this status" + "Show all except Closed"), list, "Load more", end of list. Composer: inline validation, per-field counters, name field (AC-12), submitting, signed-out → "Sign in to post" with draft kept, rate-limited and banned errors, success → post page (published or "Awaiting approval"). Post page: published, held (author / member view), 404.

## Notifications / jobs / rate limits
- No emails on create. Author subscribed for later NOTIFY emails.
- Moderation re-check job may change `moderation_state` later (MOD).
- Rate limit: 5 posts or post edits per user per hour (one shared bucket), fail open (EC-08, EC-15).

## Open questions
None open. Decided: OQ-17, OQ-19, OQ-29 … OQ-35, OQ-83, OQ-84.
