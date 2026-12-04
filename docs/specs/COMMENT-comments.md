# COMMENT — Comments and official reply
Status: ready · Slice: M1.2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md)
Sources: m1-scope §1, §2.5, §2.8, §2.11, §3 · prd §4, §5, §7 · data-model (comments, posts.comment_count, post_subscriptions)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; **[default]** = m1-scope default. See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an end user, I want to comment on an idea so that I can add my use case.
As a workspace member, I want to post one official reply that is pinned on top so that everyone sees the team's answer without reading the whole thread.

## Scope
In: flat comment list, add/edit/delete own comment, official reply (members) pinned with badge, moderation of comments, `comment_count` denormalized, commenter subscription, comment rate limit.
Out: threads (out of M1) · notification emails for official replies (NOTIFY) · admin hide/approve UI (MOD/INBOX) · showing merged-source comments on the target (MERGE).

## Acceptance criteria
- COMMENT-AC-01 Given a published post, Then its published comments are shown flat, oldest first (newest last), with author display name (or "Deleted user") and time.
- COMMENT-AC-02 Given a signed-in, non-banned end user on a published, non-merged post, When they submit a valid comment, Then a `comments` row is created, moderation decides its `moderation_state` (MOD), `posts.comment_count` is updated in the same transaction **[which states count — OQ-40]**, the end-user profile is created lazily and the user is subscribed to the post.
- COMMENT-AC-03 Given a workspace member, When they post an official reply, Then the comment has `is_official = true`, is shown pinned above all other comments with an "Official" badge, and an official-reply notification is triggered (NOTIFY-AC-02). **[several official replies, moderation of official replies, who can edit — OQ-38]**
- COMMENT-AC-04 Given the author of a comment, When they edit it, Then the body is updated and re-moderated.
- COMMENT-AC-05 Given the author of a comment, When they delete it, Then `deleted_at` is set and the comment shows as "[deleted]" in place (body hidden) **[default]**.
- COMMENT-AC-06 Given a commenter, Then they stay subscribed to the post even if they unvote (VOTE-AC-06).
- COMMENT-AC-07 Given a comment body, Then it is validated server-side (non-empty after trim, max length) and rendered safely (no raw HTML). **[format and max length — OQ-36]**

## Edge cases
- COMMENT-EC-01 Flagged or check-failed comment → pending; visible only to its author (with label, OQ-19) and to workspace members; never auto-deleted.
- COMMENT-EC-02 Editing a published comment re-moderates; if flagged it goes back to pending.
- COMMENT-EC-03 Post is merged → comment form hidden; server action rejects new comments, edits and deletes on it.
- COMMENT-EC-04 Post Closed or Shipped → **[comments allowed? — OQ-37]**
- COMMENT-EC-05 Post pending/hidden → non-author non-members get 404, so cannot comment. **[may the author comment on own pending post? — OQ-37]**
- COMMENT-EC-06 Banned end user → cannot comment, edit or delete. **[OQ-29]**
- COMMENT-EC-07 Rate limit exceeded → rejected with message, text kept in the form. **[values — OQ-34]**
- COMMENT-EC-08 Double submit of the same comment → **[no idempotency column in data model — OQ-39]**
- COMMENT-EC-09 Author account deleted → comment stays, shown as "Deleted user"; nobody can edit or delete it as author.
- COMMENT-EC-10 Deleted comment cannot be edited; deleting twice is a no-op.
- COMMENT-EC-11 Comment on another org's post (forged id) → 404; composite FK `(post_id, organization_id)` backstop.
- COMMENT-EC-12 Markdown/HTML injection attempt in body → sanitized (XSS test).
- COMMENT-EC-13 Admin hides a comment → disappears for the public; author still sees it with label (MOD-AC-07).
- COMMENT-EC-14 Official reply exists → the post becomes non-editable for its author (POST-AC-08).

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Read published comments | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Comment | ✗ → sign-in | ✓ | ✗ | OQ-17 | OQ-17 | OQ-17 |
| Edit / delete own comment | ✗ | author | ✗ | author | author | author |
| Post official reply | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Hide comment | ✗ | ✗ | ✗ | OQ-20 | ✓ | ✓ |

## Data
- Write: `comments` (body, is_official, moderation_state, deleted_at), `posts.comment_count`, `post_subscriptions`, `end_user_profiles` (lazy), `moderation_checks` (via MOD).
- Read: `posts` (status, moderation_state, org), `end_user_profiles.banned_at`, `member` (official reply).
- Constraints: composite FK `(post_id, organization_id)`; `author_id` ON DELETE SET NULL; index `(post_id, created_at)`.
- Migrations: `comments` table — M1.2 schema migration.

## UI states
List: empty ("No comments yet"), list, pinned official reply. Form: signed-out → "Sign in to comment", validation, submitting, rate-limited, banned, disabled on merged post (and per OQ-37). Own comment: edit/delete, pending label, "[deleted]" placeholder. Design pending.

## Notifications / jobs / rate limits
- Official reply → NOTIFY job (subscribers). Plain comments send no email in M1.
- Moderation re-check job (MOD).
- Rate limit: commenting per user (OQ-34).

## Open questions
OQ-17, OQ-19, OQ-29, OQ-34, OQ-36 … OQ-40.
