# ROADMAP — Public roadmap
Status: ready · Slice: M1.3 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0001](../adr/0001-next-js-modular-monolith-on-vercel.md)
Sources: m1-scope §1, §2.9, §3 · prd §4 · data-model (posts.status, status_changed_at)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an end user or visitor, I want to see what is Planned, In progress and recently Shipped so that I know the team is acting on feedback.

## Scope
In: public page `/{orgSlug}/roadmap` with three columns derived from post status, caching and revalidation, SEO/OG.
Out: own data / manual ordering, custom columns, private roadmap (all out of M1).

## Acceptance criteria
- ROADMAP-AC-01 Given any visitor, When they open the roadmap, Then they see three columns — Planned, In progress, Shipped — each listing published posts of the org's default board in that status, with title, vote count and link to the post page. **[order within a column, voting from the roadmap — OQ-63]**
- ROADMAP-AC-02 Given the Shipped column, Then it lists only posts whose `status_changed_at` is within the last 90 days.
- ROADMAP-AC-03 Given the roadmap is cached (Cache Components), When a post's status, moderation state or merge state changes, Then that org's roadmap is revalidated so the next visitor sees the change.
- ROADMAP-AC-04 Given the roadmap page, Then it is indexable, with title/meta and an OG image (OG image in M1.4).
- ROADMAP-AC-05 Given the roadmap has no own tables, Then everything is derived from `posts` (no migration).

## Edge cases
- ROADMAP-EC-01 Empty column → empty state text per column; empty roadmap → "Nothing on the roadmap yet".
- ROADMAP-EC-02 Pending, hidden or merged posts never appear.
- ROADMAP-EC-03 A post shipped 90 days ago drops off without any status change → cache lifetime must expire at least daily. **[OQ-63]**
- ROADMAP-EC-04 Statuses Open, Under review, Closed never appear.
- ROADMAP-EC-05 Cache is per org: revalidating org A never serves or clears org B's roadmap content incorrectly; cache keys include the org.
- ROADMAP-EC-06 Status changed via changelog publish "mark as Shipped" (CHANGELOG-AC-03) → revalidated like any status change.
- ROADMAP-EC-07 Posts by deleted users shown normally (author not displayed on the roadmap or shown as "Deleted user").
- ROADMAP-EC-08 Unknown org slug → 404.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| View roadmap | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

## Data
Read only: `posts` (status, moderation_state, status_changed_at, vote_count, board_id), `organization`. No migrations.

## UI states
Three columns (stacked on mobile), per-column empty state, loading skeleton on first render. Design pending.

## Notifications / jobs / rate limits
None. Revalidation triggered by INBOX, MERGE, MOD, CHANGELOG writes.

## Open questions
OQ-63.
