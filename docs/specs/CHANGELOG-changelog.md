# CHANGELOG — Changelog
Status: ready · Slice: M1.4 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: m1-scope §1, §2.10, §2.11, §3, §4 · prd §7 · data-model (changelog_entries, changelog_entry_posts, email_deliveries)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; **[default]** = m1-scope default. See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a workspace member, I want to publish a changelog entry linked to the ideas it delivers so that everyone who asked for them hears about it once.
As an end user, I want to read what shipped and get one email when something I voted for ships.

## Scope
In: entry CRUD (title, Markdown body), link posts, save draft, publish with "mark linked posts as Shipped" (checked by default), unpublish, public changelog list + entry page, RSS feed **[default]**, SEO/OG, trigger of the changelog email (NOTIFY).
Out: scheduled publishing (out of M1) · GitHub drafts (GHDRAFT) · email delivery mechanics (NOTIFY).

## Acceptance criteria
- CHANGELOG-AC-01 Given an authorized member (OQ-64), When they create an entry with title and Markdown body and save it, Then a `changelog_entries` row with `status = draft`, a random `public_id` and author is stored; drafts are not publicly visible.
- CHANGELOG-AC-02 Given an entry, When the member links or unlinks posts of the same org, Then `changelog_entry_posts` rows are added/removed. **[which posts are linkable — OQ-66]**
- CHANGELOG-AC-03 Given a draft, When the member publishes with "mark linked posts as Shipped" checked (default), Then in one transaction the entry gets `status = published` and `published_at = now`, and every linked post not already Shipped gets status Shipped with a history row (as INBOX-AC-04); unchecked → post statuses unchanged. **[double emails — OQ-65]**
- CHANGELOG-AC-04 Given an entry is published, Then the changelog email job is triggered for voters of linked posts (NOTIFY-AC-03).
- CHANGELOG-AC-05 Given any visitor, When they open `/{orgSlug}/changelog`, Then they see published entries, newest `published_at` first, each linking to `/{orgSlug}/changelog/{public_id}` showing title, rendered body, date and linked (published) posts.
- CHANGELOG-AC-06 Given a published entry, When the member unpublishes it, Then it disappears from public pages and RSS (404 on its URL); emails already sent stay sent.
- CHANGELOG-AC-07 Given the org changelog, Then an RSS feed of published entries is available **[default]**.
- CHANGELOG-AC-08 Given public changelog pages, Then they are indexable with title/meta and OG image; drafts are never indexable.

## Edge cases
- CHANGELOG-EC-01 User voted on 3 linked posts → exactly one email for that entry (`event_key = changelog:{entryId}`).
- CHANGELOG-EC-02 Entry edited after publishing → no new emails.
- CHANGELOG-EC-03 Unpublish then republish → no second email (same event key). **[published_at on republish — OQ-67]**
- CHANGELOG-EC-04 Entry with no linked posts → publishes; no emails.
- CHANGELOG-EC-05 Body Markdown with raw HTML / scripts → sanitized (same renderer as POST).
- CHANGELOG-EC-06 Linking a pending, hidden or merged post → **[OQ-66]**; a linked post later merged is shown as its target.
- CHANGELOG-EC-07 Voters who are banned, unsubscribed, deleted, or whose org preference is "none" get no email (NOTIFY-EC-02). **[post-level unsubscribe vs changelog audience — OQ-66]**
- CHANGELOG-EC-08 Demo org publish → no real emails (DEMO).
- CHANGELOG-EC-09 Draft URL opened publicly → 404.
- CHANGELOG-EC-10 Double-click on Publish → one publish, one email job (idempotent on entry id).
- CHANGELOG-EC-11 Post from another org linked by forged id → rejected (composite FK).
- CHANGELOG-EC-12 Deleting entries → **[not in docs — OQ-67]**
- CHANGELOG-EC-13 Linked post page shows a "Shipped in <entry>" link? → **[not in docs — OQ-68]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Read published entries / RSS | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Read drafts | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Write / link / publish / unpublish | ✗ | ✗ | ✗ | OQ-64 | ✓ | ✓ |

## Data
- Write: `changelog_entries`, `changelog_entry_posts`, `posts.status` + `post_status_changes` (mark Shipped).
- Read: `posts`, `votes` (audience, via NOTIFY).
- Migrations: `changelog_entries`, `changelog_entry_posts`, enum `changelog_status` — M1.4.

## UI states
Admin: entries list (draft/published badges, empty state), editor with Markdown preview, post linker, publish dialog with "mark as Shipped" checkbox and "N people will be emailed" estimate, unpublish confirm. Public: list (empty: "No updates yet"), entry page. Design pending.

## Notifications / jobs / rate limits
- Publish → NOTIFY changelog job (one email per user per entry).
- Status changes to Shipped → roadmap revalidation; status-change emails per OQ-65.

## Open questions
OQ-64 … OQ-68.
