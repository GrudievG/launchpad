# POST — Posts and the public board
Status: ready · Slice: M1.2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §0, §1, §2.3, §3 · prd §3, §4, §7 · data-model (posts, boards, end_user_profiles, post_subscriptions)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; **[default]** = m1-scope default. See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an end user, I want to post an idea (even if I start typing before signing in) and see the board of ideas so that I can ask for what I need and see what others asked for.
As a visitor, I want to read the board and individual posts without an account so that I can find existing ideas first.

## Scope
In: public board (default board) with sort and status filter, post page, create post, draft in localStorage + auto-submit after sign-in, idempotent submit, author edit/delete, Markdown rendering with sanitization, pending/hidden visibility, SEO basics (indexable public pages, `noindex` for pending), lazy end-user profile, author subscription, posting rate limit.
Out: voting (VOTE — except triggering the author auto-vote) · comments (COMMENT) · moderation pipeline internals (MOD) · merge redirect (MERGE) · admin hide/status (INBOX) · OG images (M1.4 polish, tracked in this spec as AC-11 but built in M1.4) · Trending sort, attachments, multiple boards UI, private boards.

## Acceptance criteria
- POST-AC-01 Given any visitor, When they open `/{orgSlug}`, Then they see published posts of the default board (title, short body, status, vote count, comment count), never pending/hidden/merged ones.
- POST-AC-02 Given the board, When the visitor picks sort Top or New, Then posts are ordered by `vote_count` desc or `created_at` desc. **[default sort, tie-break, pagination — OQ-31]**
- POST-AC-03 Given the board, When the visitor filters by a status, Then only published posts in that status are listed. **[default filter — OQ-31]**
- POST-AC-04 Given a signed-in end user, When they submit a valid title and body, Then in one transaction: a post with a new `public_id` is created on the default board with `status = open`, the author's vote is added (VOTE-AC-04), the author is subscribed, the end-user profile is created lazily, and moderation decides `moderation_state` (MOD).
- POST-AC-05 Given a signed-out visitor typing an idea, Then the draft is kept in localStorage under a key that includes the org slug; When they submit, Then they are sent to sign-in and, on return (AUTH-AC-06), the draft is submitted automatically with its idempotency key and then cleared.
- POST-AC-06 Given a published post, When anyone opens `/{orgSlug}/p/{public_id}`, Then they see title, Markdown-rendered body, status, vote count/button, comments, author display name (or "Deleted user"), created date. **[show public status-change notes? — OQ-33]**
- POST-AC-07 Given the author of an editable post (AC-08 rule), When they edit title/body, Then the post is updated and re-moderated (MOD-AC-01).
- POST-AC-08 Given a post whose status is not Open or that has an official reply, Then the author can no longer edit it **[default]**.
- POST-AC-09 Given the author is the only voter on their post, When they delete it, Then the post disappears from the board and its URL returns 404 **[default]**. **[deletion mechanism — OQ-30]**
- POST-AC-10 Given published board, post, pages, Then they are indexable with title and meta description; pending/hidden posts and admin pages carry `noindex`.
- POST-AC-11 (M1.4) Given a published post page, Then it has an OG image with the post title and org name.

## Edge cases
- POST-EC-01 Double submit (double click, retry after network error, auto-submit racing a manual submit) → same idempotency key per draft; `unique (author_id, idempotency_key)` → exactly one post; the retry returns the existing post.
- POST-EC-02 Empty or whitespace-only title → rejected; title > 120 chars or body > 5,000 chars → rejected server-side (zod) **[default limits]**. **[is body optional? — OQ-32]**
- POST-EC-03 Body containing raw HTML, `<script>`, `javascript:` links → rendered as sanitized Markdown; no raw HTML executes (XSS test).
- POST-EC-04 Pending or hidden post → 404 for everyone except the author and workspace members; `noindex`; the author sees it with an "under review" label. **[label wording — OQ-19]**
- POST-EC-05 Draft saved for org A never appears on org B's board (localStorage key by org slug).
- POST-EC-06 Author tries to delete a post that has other voters → rejected; only admins can hide it **[default]**.
- POST-EC-07 Banned end user submits a post (including an auto-submitted draft) → rejected with a message; draft kept locally. **[ban blocks posting — OQ-29]**
- POST-EC-08 Posting rate limit exceeded → rejected with "slow down" message; draft kept. **[values — OQ-34]**
- POST-EC-09 Visitor starts a draft in browser A but opens the magic link in browser B → B has no draft; user lands on the board signed in; A still holds the draft and auto-submits once A is signed in. **[proposed — OQ-35]**
- POST-EC-10 `public_id` of another org's post under this org's slug → 404 (ORG-EC-06).
- POST-EC-11 Author account deleted → post stays, author shown as "Deleted user"; nobody can edit or delete it as author.
- POST-EC-12 Merged post URL → redirect to target (MERGE-AC-02).
- POST-EC-13 Moderation decides pending on an auto-submitted draft → author sees the post page with the "under review" label, not an error.
- POST-EC-14 Edit submitted after an admin changed the status (race) → server re-checks the edit lock and rejects.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Read board / published post | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Read pending/hidden post | ✗ (404) | author only | author only | ✓ | ✓ | ✓ |
| Create post | ✗ → sign-in, draft kept | ✓ | ✗ (OQ-29) | OQ-17 | OQ-17 | OQ-17 |
| Edit own post (while editable) | ✗ | author | ✗ (OQ-29) | author | author | author |
| Delete own post (sole voter) | ✗ | author | ✗ (OQ-29) | author | author | author |
| Hide any post | ✗ | ✗ | ✗ | OQ-20 | ✓ | ✓ |

## Data
- Write: `posts` (title, body, status, moderation_state, public_id, idempotency_key, board_id), `votes` + `posts.vote_count` (author vote), `post_subscriptions`, `end_user_profiles` (lazy), `moderation_checks` (via MOD).
- Read: `boards` (default), `organization` (slug → id, moderation_mode), `comments` (official reply exists → edit lock), `post_status_changes` (OQ-33).
- Constraints: `unique (author_id, idempotency_key)`; `posts.author_id` ON DELETE SET NULL; composite FK to boards; indexes per data-model.
- Migrations: `boards` (M1.1), `posts`, `votes`, `post_subscriptions`, `end_user_profiles`, enums `post_status`, `moderation_state` — M1.2 schema migration.

## UI states
Board: empty ("No ideas yet"), loading skeleton, filtered-empty ("No posts with this status"), list. Submit form: inline validation, char counters, submitting, signed-out → "Sign in to post" with draft kept, rate-limited and banned errors, success → post page (published or "under review"). Post page: published, pending (author view), 404. Design pending (UI design session before M1.2).

## Notifications / jobs / rate limits
- No emails on create. Author subscribed for later NOTIFY emails.
- Moderation re-check job may change `moderation_state` later (MOD).
- Rate limit: posting per user (OQ-34).

## Open questions
OQ-17, OQ-19, OQ-29 … OQ-35.
