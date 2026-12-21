# COMMENT — Comments and official reply
Status: in-progress · Slice: M1.2 · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) · plan [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) · PR(s) [#13](https://github.com/GrudievG/launchpad/pull/13) · UI: [m1.2-public-board-ui](../design/m1.2-public-board-ui.md) · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md), [ADR-0013](../adr/0013-moderation-classifier-may-run-in-the-request.md)
Sources: m1-scope §1, §2.5, §2.8, §2.11, §3 · prd §4, §5, §7 · data-model (comments, posts.comment_count, post_subscriptions)

Items tagged **[decided — OQ-xx]** were settled in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md) (2026-12-20); **[default]** = m1-scope default. Items marked **Deferred (M1.x)** are not built in M1.2 and need no M1.2 test.

## Problem / user story
As an end user, I want to comment on an idea so that I can add my use case.
As a workspace member, I want to post official replies that are pinned on top so that everyone sees the team's answer without reading the whole thread.

## Scope
In: flat comment list, add/edit/delete own comment, official replies (members) pinned with badge, moderation of comments, `comment_count` denormalized, idempotent submit, display name asked once, commenter subscription, comment rate limit.
Out: threads (out of M1) · notification emails for official replies (NOTIFY, M1.4 — OQ-86) · admin approve/hide/unhide UI (M1.3, OQ-83) · showing merged-source comments on the target (MERGE).

## Acceptance criteria
- COMMENT-AC-01 Given a published post, Then its published comments are shown flat, oldest first (newest last), with author display name (or "Deleted user", or "Anonymous user" while the name is held — MOD-AC-12) and time.
- COMMENT-AC-02 Given a signed-in, non-banned user on a published, non-merged post, When they submit a valid comment, Then a `comments` row is created, moderation decides its `moderation_state` (MOD), the end-user profile is created lazily and the user is subscribed to the post (also after an earlier unsubscribe — OQ-16). `posts.comment_count` counts published, non-deleted comments and is updated in the same transaction as every change of that set: create (if published), publish by re-check, hide and unhide (M1.3), delete. **[decided — OQ-40]**
- COMMENT-AC-03 Given a workspace member, When they post an official reply, Then the comment has `is_official = true` and is shown pinned above all other comments with an "Official" badge; several official replies are allowed, pinned oldest first. Official replies skip the classifier: one `rules` check row is logged with decision `publish`. **Deferred (M1.4):** the official-reply email (NOTIFY-AC-02); replies made before M1.4 are never emailed. **[decided — OQ-38, OQ-86]**
- COMMENT-AC-04 Given the author of a comment, When they edit it, Then the body is updated and re-moderated.
- COMMENT-AC-05 Given the author of a comment, When they delete it, Then `deleted_at` is set and the comment shows as "[deleted]" in place (body hidden) **[default]**.
- COMMENT-AC-06 Given a commenter, Then they stay subscribed to the post even if they unvote (VOTE-AC-06).
- COMMENT-AC-07 Given a comment body, Then it is validated server-side (non-empty after trim, max 2,000 chars) and rendered as Markdown with the same sanitizer as posts (no raw HTML). **[decided — OQ-36]**
- COMMENT-AC-08 Given any workspace member, When they edit or delete an official reply (their own or another member's), Then it is updated (no re-moderation, no email) or shown as "[deleted]". **[decided — OQ-38]**
- COMMENT-AC-09 Given a signed-in user whose `user.name` is empty, When they open the comment form, Then it shows the required "Your name on the board" field (same rule as POST-AC-12). **[decided — OQ-84]**

## Edge cases
- COMMENT-EC-01 Flagged or check-failed comment → pending; visible only to its author (labelled "Awaiting approval", OQ-19) and to workspace members; never auto-deleted.
- COMMENT-EC-02 Editing a published comment re-moderates; if flagged it goes back to pending.
- COMMENT-EC-03 Post is merged → comment form hidden; server action rejects new comments, edits and deletes on it.
- COMMENT-EC-04 Post Closed or Shipped → comments stay open for everyone (new, edit, delete). **[decided — OQ-37]**
- COMMENT-EC-05 Post pending or hidden → nobody can comment, members included; non-author non-members get 404; the author sees "Comments open once the post is approved." **[decided — OQ-37]**
- COMMENT-EC-06 Banned end user → cannot comment, edit or delete. **[decided — OQ-29]**
- COMMENT-EC-07 Rate limit (20 per user per 10 minutes; creating and editing a comment share one per-user bucket, so each edit counts as a comment) exceeded → rejected with "You're commenting too fast…", text kept in the form. Limiter unavailable → fail open for both (error to Sentry). **[decided — OQ-34; edits share the bucket — 2026-12-21]**
- COMMENT-EC-08 Double submit of the same comment → the form sends one idempotency key per comment draft; `unique (author_id, idempotency_key)` on `comments` → exactly one comment; the retry returns the existing one. **[decided — OQ-39]**
- COMMENT-EC-09 Author account deleted → comment stays, shown as "Deleted user"; nobody can edit or delete it as author.
- COMMENT-EC-10 Deleted comment cannot be edited; deleting twice is a no-op.
- COMMENT-EC-11 Comment on another org's post (forged id) → 404; composite FK `(post_id, organization_id)` backstop.
- COMMENT-EC-12 Markdown/HTML injection attempt in body → sanitized (XSS test).
- COMMENT-EC-13 **Deferred (M1.3):** Admin hides a comment → disappears for the public; author still sees it labelled "Hidden" (MOD-AC-07).
- COMMENT-EC-14 Official reply exists → the post becomes non-editable for its author (POST-AC-08).
- COMMENT-EC-15 A non-member tries to post with `is_official = true` (forged request) → rejected.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Read published comments | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Comment | ✗ → sign-in | ✓ | ✗ | ✓ | ✓ | ✓ |
| Edit / delete own comment | ✗ | author | ✗ | author | author | author |
| Post official reply | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Edit / delete any official reply | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Hide / unhide comment (M1.3) | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
Members comment as end users on their own board (OQ-17). Moderation is Admin/Owner only (OQ-20).

## Data
- Write: `comments` (body, is_official, moderation_state, deleted_at, idempotency_key), `posts.comment_count`, `post_subscriptions`, `end_user_profiles` (lazy), `user.name` (AC-09), `moderation_checks` (via MOD).
- Read: `posts` (status, moderation_state, org), `end_user_profiles.banned_at`, `member` (official reply).
- Constraints: composite FK `(post_id, organization_id)`; `author_id` ON DELETE SET NULL; index `(post_id, created_at)`; unique `(author_id, idempotency_key)`.
- Migrations: `comments` table (incl. `idempotency_key`) — M1.2 schema migration.

## UI states
Layout and copy: [docs/design/m1.2-public-board-ui.md](../design/m1.2-public-board-ui.md).
List: empty ("No comments yet"), list, pinned official replies. Form: signed-out → "Sign in to comment", name field (AC-09), validation, counter /2,000, submitting, rate-limited, banned, hidden on merged and held posts. Members: checkbox "Post as official reply (pinned)" (M1.4 adds "emails subscribers"). Own comment: edit/delete, "Awaiting approval" label, "[deleted]" placeholder.

## Notifications / jobs / rate limits
- Official reply → NOTIFY job from M1.4 (subscribers). No emails in M1.2. Plain comments send no email in M1.
- Moderation re-check job (MOD).
- Rate limit: 20 comments or comment edits per user per 10 minutes (one shared bucket), fail open (EC-07).

## Open questions
None open. Decided: OQ-17, OQ-19, OQ-29, OQ-34, OQ-36 … OQ-40, OQ-84, OQ-86.
