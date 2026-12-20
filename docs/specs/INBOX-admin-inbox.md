# INBOX — Admin inbox and triage
Status: ready · Slice: M1.3 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §0, §1, §2.8, §2.6, §3 · prd §1, §4, §7 · data-model (posts, post_status_changes, tags, post_tags, end_user_profiles.banned_at)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a workspace member, I want every post in one list with filters and sorting by votes or revenue, and quick actions (status, tags, reply, merge, hide, ban), so that I can triage feedback quickly and answer once to everyone.

## Scope
In: inbox list (all posts incl. pending/hidden), filters (status, tag, company, moderation state), sorts (votes, MRR-weighted, newest), post detail for members (voters with company/MRR, status history, moderation checks), change status with optional public note + history, tags (create, assign, remove), entry points to official reply (COMMENT), merge (MERGE), approve / hide / unhide (MOD-AC-07, moved here from M1.2 — OQ-83), mode `approve_all` in settings (MOD-AC-03, OQ-83), approving held display names (MOD-AC-12), ban end user.
Out: merge logic (MERGE) · moderation decisions (MOD) · emails (NOTIFY) · MRR formula (COMPANY) · roadmap rendering (ROADMAP) · custom statuses, multiple boards.

## Acceptance criteria
- INBOX-AC-01 Given a workspace member, When they open the inbox, Then they see all posts of their org in any moderation state (published, pending, hidden); merged posts only when filtering for status merged.
- INBOX-AC-02 Given the inbox, When the member filters by status, tag, company and/or moderation state, Then only matching posts are shown (filters combine with AND). **[company filter semantics — OQ-55]**
- INBOX-AC-03 Given the inbox, When sorting by votes, MRR-weighted score or newest, Then posts are ordered by `vote_count` desc, COMPANY-AC-07 score desc, or `created_at` desc.
- INBOX-AC-04 Given a member changes a post's status (optionally with a public note), Then `posts.status` and `status_changed_at` are updated, a `post_status_changes` row (from, to, note, changed_by) is written in the same transaction, the roadmap/board caches are revalidated (ROADMAP-AC-03), and the debounced status-change notification is triggered (NOTIFY-AC-01).
- INBOX-AC-05 Given the status picker, Then it offers Open, Under review, Planned, In progress, Shipped, Closed — never `merged` (set only by MERGE). **[transition rules — OQ-56]**
- INBOX-AC-06 Given a member, When they create a tag (name, color) and add/remove it on posts, Then `tags` (unique name per org) and `post_tags` are updated. **[edit/delete tags — OQ-58]**
- INBOX-AC-07 Given a post detail in the inbox, Then the member sees the voters (name, email, company, plan, MRR; anonymized shown as "Deleted user"), the status history, moderation check results, and the post's comments including pending/hidden ones.
- INBOX-AC-08 Given an Admin/Owner (OQ-20), When they ban an end user from the post detail, Then `end_user_profiles.banned_at` is set for this org; the user can no longer vote/post/comment in this org (VOTE-EC-05, POST-EC-07, COMMENT-EC-06); existing votes stay. **[unban, pending content — OQ-57]**
- INBOX-AC-09 Given admin pages, Then they are `noindex` and require `requireMember` on every request.

## Edge cases
- INBOX-EC-01 Two members change the same post at once → last write wins; both changes are recorded in history; notifications are debounced (NOTIFY-EC-03).
- INBOX-EC-02 Status flipped back and forth quickly → notification job sends only if the final status differs from `last_notified_status` (NOTIFY).
- INBOX-EC-03 Status set to its current value → no-op: no history row, no notification.
- INBOX-EC-04 Status change on a merged post → rejected (read-only).
- INBOX-EC-05 Status change on a pending/hidden post → **[allowed? emails? — OQ-56]**
- INBOX-EC-06 Non-member or removed member → 404 / action rejected (ORG-EC-07, MEMBER-EC-04).
- INBOX-EC-07 Duplicate tag name (case) in one org → rejected by unique constraint.
- INBOX-EC-08 Tag or post id from another org → rejected (composite FKs / tenant helpers).
- INBOX-EC-09 Banning a workspace member or yourself → **[OQ-57]**
- INBOX-EC-10 Status set to Closed/Shipped → voting disabled on that post (VOTE-EC-04); Shipped counts for the roadmap's 90-day window from `status_changed_at`.
- INBOX-EC-11 Large inbox → cursor pagination, 20 per page, "Load more" (same as the board). **[decided — OQ-31]**
- INBOX-EC-12 Demo session → all triage actions allowed; emails not sent (DEMO).

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| View inbox, filters, sorts, voters | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Change status, tags, official reply, merge | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Create tags | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Hide / approve / unhide, ban / unban | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |

## Data
- Write: `posts.status`, `posts.status_changed_at`, `post_status_changes`, `tags`, `post_tags`, `end_user_profiles.banned_at`.
- Read: `posts`, `votes`, `end_user_profiles`, `companies`, `comments`, `moderation_checks`.
- Migrations: `post_status_changes`, `tags`, `post_tags` — M1.3 (or M1.2 if status history is created with posts).

## UI states
Inbox: loading, empty org ("No feedback yet — share your board link"), filtered-empty, list with counts and badges (status, moderation state, tags). Post detail panel/page: actions with optimistic or pending states, status dialog with optional public note, ban confirm. Errors: forbidden (role), conflict refreshed. Design pending (admin inbox design session before M1.3).

## Notifications / jobs / rate limits
- Status change → NOTIFY debounced job. Official reply → NOTIFY.
- Roadmap/board cache revalidation on status change.
- No rate limits for members.

## Open questions
OQ-20, OQ-31, OQ-55 … OQ-58.
