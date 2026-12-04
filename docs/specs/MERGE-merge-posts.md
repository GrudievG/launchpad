# MERGE — Merge duplicate posts
Status: ready · Slice: M1.3 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §1, §2.4, §2.5, §2.8 · prd §4 · data-model (posts.merged_into_id + check, votes, post_subscriptions, key decision 5)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a workspace member, I want to merge a duplicate idea into the main one so that votes and followers are combined and the demand signal is in one place.
As an end user who voted on the duplicate, I want my vote and updates to follow to the main post.

## Scope
In: merge source → target, target resolution through merge chains, self/cycle rejection, moving votes and subscriptions with dedupe, recounting both posts, source read-only + redirect, "Merged from" block on target, history row.
Out: unmerge (out of M1; `merged_into_id` keeps it possible) · AI duplicate suggestions (DUP) · merge notifications (OQ-62).

## Acceptance criteria
- MERGE-AC-01 Given a member merges source A into target B (same org), Then in one transaction: A's votes move to B (`ON CONFLICT DO NOTHING` per user), A's subscriptions move to B (deduped), `vote_count` of A and B are recomputed from `votes`, A gets `status = merged` and `merged_into_id = B`, and a `post_status_changes` row (A: old status → merged) is written.
- MERGE-AC-02 Given A is merged, When anyone opens A's URL, Then they are redirected to B's URL. **[redirect status code — OQ-60]**
- MERGE-AC-03 Given B has merged sources, Then B's page shows a collapsed "Merged from" block per source with its title, body and its published comments.
- MERGE-AC-04 Given A is merged, Then A is read-only: no voting (VOTE-EC-04), no comments (COMMENT-EC-03), no edits, no status changes (INBOX-EC-04).
- MERGE-AC-05 Given A is merged, Then A is absent from the public board, roadmap and default inbox views (visible under inbox filter "merged").
- MERGE-AC-06 Given a merge, Then `merged_into_id` is kept so unmerge remains possible later; the check `status = merged ⇔ merged_into_id IS NOT NULL` always holds.
- MERGE-AC-07 Given the merge picker, Then a member can choose the target among posts of the same org only (how to find it — search by title or list — is a design decision).

## Edge cases
- MERGE-EC-01 Merge A → B where B is already merged into C → resolved to C (follow the chain to a non-merged post).
- MERGE-EC-02 Merge a post into itself → rejected.
- MERGE-EC-03 Merge that would create a cycle (target resolves to A) → rejected.
- MERGE-EC-04 User voted on both A and B → exactly one vote on B; B's `vote_count` counts them once.
- MERGE-EC-05 Anonymized votes on A (`user_id NULL`) → all move to B (NULLs never conflict) and keep counting.
- MERGE-EC-06 A and B in different orgs (forged id) → rejected; composite FKs make it impossible at DB level.
- MERGE-EC-07 Concurrent vote on A while the merge runs → either lands before (moved) or is rejected after (A merged); never lost or double-counted (transaction + row lock on A).
- MERGE-EC-08 A already had sources merged into it (X → A), then A → B → **[repoint X to B? — OQ-60]**
- MERGE-EC-09 A has tags or is linked to a changelog entry → **[OQ-59]**
- MERGE-EC-10 A is pending/hidden, or B is Closed/Shipped → **[allowed? — OQ-61]**
- MERGE-EC-11 Subscribers of A who unsubscribed from B earlier → **[OQ-16 applies]**
- MERGE-EC-12 Two members merge the same A into different targets concurrently → first commit wins; the second sees "already merged into …".

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Merge | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Follow redirect / see "Merged from" | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Data
- Write: `votes.post_id` (move), `post_subscriptions` (move), `posts.vote_count` (A and B), `posts.status`, `posts.merged_into_id`, `post_status_changes`.
- Read: `posts` (chain resolution), `comments` of sources (display).
- Migrations: none beyond M1.2/M1.3 schema (check constraint on posts is in the posts migration).

## UI states
Merge dialog: target search, preview ("N votes, M subscribers move; K duplicates"), confirm, loading, errors (self, cycle, already merged). Target page: "Merged from" collapsible blocks. Source URL: redirect. Design pending.

## Notifications / jobs / rate limits
None in M1 (OQ-62). Board/roadmap caches revalidated after merge.

## Open questions
OQ-16, OQ-59 … OQ-62.
