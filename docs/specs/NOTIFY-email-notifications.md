# NOTIFY — Email notifications
Status: ready · Slice: M1.4 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0005](../adr/0005-inngest-for-background-jobs.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md)
Sources: m1-scope §1, §2.8, §2.10, §2.11 · prd §7 · data-model (post_subscriptions, email_deliveries, posts.last_notified_status, end_user_profiles.email_notifications) · kickoff "Confirmed on 2026-12-03"

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an end user who posted, voted or commented, I want an email when the idea's status changes, when the team replies officially, and when it ships in a changelog so that I know I was heard — and I want to stop these emails with one click.

## Scope
In: three email types (status change, official reply, changelog published), audiences, debounce of status emails, Inngest jobs with idempotency ledger, one-click unsubscribe without login, per-org preference all/none, dev/preview sink, retries.
Out: digests (out of M1) · magic-link email (AUTH, in request per ADR-0011) and invite email (MEMBER, own Inngest job) · comment notifications for plain comments · moderation notifications (OQ-48).

## Acceptance criteria
- NOTIFY-AC-01 Given a post's status changes (INBOX/CHANGELOG), Then a job waits ~5 minutes, reads the latest status, and if it differs from `posts.last_notified_status` sends one email per subscriber (author, voters, commenters via `post_subscriptions`) with the new status and the public note, then sets `last_notified_status`.
- NOTIFY-AC-02 Given an official reply is published, Then each subscriber of the post gets one email with the reply text. Official replies created before NOTIFY ships (M1.2–M1.3) are never emailed (no backfill); M1.4 also changes the members' checkbox copy to "Post as official reply (pinned, emails subscribers)". **[decided — OQ-86]**
- NOTIFY-AC-03 Given a changelog entry is published, Then each voter of any linked post gets exactly one email for that entry.
- NOTIFY-AC-04 Given any email, Then it is sent only from an Inngest function inside `step.run()`, never in the request; before sending, an `email_deliveries` row with `unique (user_id, event_key)` is claimed, so retries never double-send; status moves queued → sent/failed with the provider message id.
- NOTIFY-AC-05 Given any notification email, Then it includes a one-click unsubscribe link and `List-Unsubscribe` / `List-Unsubscribe-Post` headers; the link works without login using a signed token. **[what it unsubscribes from — OQ-69]**
- NOTIFY-AC-06 Given a signed-in user, When they set their email preference for an org to "none", Then they receive no notification emails from that org; "all" restores them. **[where in the UI — OQ-71; per user vs per org — OQ-18]**
- NOTIFY-AC-07 Given dev or preview environments, Then no real email is sent (sink / Resend test mode); production only sends for real.
- NOTIFY-AC-08 Given email content includes user-generated text (titles, notes, replies), Then it is escaped/sanitized in the template.

## Edge cases
- NOTIFY-EC-01 Resend down or rate-limited → step retries with backoff; the ledger ensures at most one email per (user, event).
- NOTIFY-EC-02 Unsubscribed, banned (in that org) or deleted users get nothing; the job re-checks eligibility at send time, not only at enqueue time.
- NOTIFY-EC-03 Status flipped back and forth within the window → zero emails if it ends at the last notified status, otherwise one email for the final status.
- NOTIFY-EC-04 Status change on a pending/hidden post → no email (OQ-56).
- NOTIFY-EC-05 The member who made the change is also subscribed → **[exclude actor? — OQ-70]**
- NOTIFY-EC-06 Official reply hidden, deleted or edited before the job runs → job re-reads it; skips if no longer published; edits never trigger a second email.
- NOTIFY-EC-07 Subscribers moved by MERGE receive later emails for the target.
- NOTIFY-EC-08 Demo org → never sends real email (DEMO).
- NOTIFY-EC-09 Unsubscribe token tampered/invalid → error page, nothing changes; token for a deleted user/org → "nothing to unsubscribe" page.
- NOTIFY-EC-10 Event keys must let later, different status changes notify again while dedupe retries. **[event_key format — OQ-72]**
- NOTIFY-EC-11 Large audiences → fan-out in batches/steps respecting Resend rate limits; one failed recipient doesn't block others.
- NOTIFY-EC-12 Org or post deleted while a job is waiting → job ends without sending.
- NOTIFY-EC-13 Workspace members as subscribers → preference location per OQ-18.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| One-click unsubscribe (token) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Change own email preference | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Receive emails | — | ✓ | ✗ | OQ-18 | OQ-18 | OQ-18 |

## Data
- Write: `email_deliveries`, `posts.last_notified_status`, `post_subscriptions` (unsubscribe), `end_user_profiles.email_notifications`.
- Read: `post_subscriptions`, `votes` (changelog audience), `post_status_changes`, `comments`, `end_user_profiles` (banned_at, preference), `user.email`.
- Migrations: `email_deliveries` — M1.4 (`post_subscriptions` from M1.2).

## UI states
Unsubscribe landing page (success, invalid, already unsubscribed). Preference toggle (OQ-71). Email templates: status change, official reply, changelog — plain, accessible, with unsubscribe footer. Design pending.

## Notifications / jobs / rate limits
- Jobs: `notify/status-changed` (debounce ~5 min), `notify/official-reply`, `notify/changelog-published`; each recipient send in its own `step.run` keyed by `(user, event_key)`.
- Resend rate limits respected by the jobs; no user-facing rate limits.

## Open questions
OQ-18, OQ-56, OQ-69 … OQ-72.
