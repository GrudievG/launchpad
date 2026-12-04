# DEMO — Demo org
Status: ready · Slice: M1.4 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: m1-scope §1, §2.12 · prd §2 · data-model (organization.is_demo) · project-brief §5, §8

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a reviewer (e.g. a hiring manager), I want to try the admin side with one click, on realistic data, without signing up, so that I can judge the product in a few minutes.

## Scope
In: seeded demo org "Acme Notes" (`is_demo = true`), one-click demo admin login, shared and writable demo, banner, nightly idempotent reset job, server-side blocking of outbound and destructive actions in demo sessions.
Out: per-reviewer sandboxes (shared on purpose) · billing (no billing in M1).

## Acceptance criteria
- DEMO-AC-01 Given the seed, Then org "Acme Notes" exists with `is_demo = true` and realistic data: posts in every status (incl. merged, pending), votes, comments with an official reply, tags, companies with domains and MRR, end users linked to companies, status history and published + draft changelog entries.
- DEMO-AC-02 Given a visitor, When they click "Try the demo", Then they are signed in as the demo admin user (no email, no OAuth) and land in the demo org's admin inbox. **[role — OQ-73]**
- DEMO-AC-03 Given any demo page (public or admin), Then a banner says "Shared demo — resets nightly".
- DEMO-AC-04 Given the nightly schedule, Then a job resets the demo org to the seed state; running it twice gives the same result (idempotent).
- DEMO-AC-05 Given a demo session, When it tries to send real email, invite members, change billing-like settings or delete the org, Then the server action rejects it (not only hidden in UI). **[what counts as billing-like in M1, other blocked actions — OQ-73]**
- DEMO-AC-06 Given the demo org, Then no real email is ever sent from it, regardless of who acts (status changes, replies, changelog).
- DEMO-AC-07 Given a demo session, When it tries to create a new organization, Then the server action rejects it ("Disabled in the shared demo"), so the demo login can't be used to set up real orgs. Tested in ORG-AC-12.

## Edge cases
- DEMO-EC-01 Two reviewers edit at the same time → they see each other's changes; acceptable (banner explains).
- DEMO-EC-02 Reset fails halfway → next run (or retry) completes it; seed is re-runnable from any state.
- DEMO-EC-03 Reset while a reviewer is active → **[session handling — OQ-76]**
- DEMO-EC-04 Real users post/vote/comment on the demo public board → **[allowed? wiped on reset? profiles? — OQ-74]**
- DEMO-EC-05 Demo content is public and editable by anyone → abuse (offensive changelog/post published under the demo) → **[noindex demo, moderation of demo admin content — OQ-75]**
- DEMO-EC-06 Demo user tries to delete its own account → **[OQ-73]** (creating an org is blocked by DEMO-AC-07; email change doesn't exist in M1).
- DEMO-EC-07 Org deletion job never deletes the demo org.
- DEMO-EC-08 Counters after reset consistent (`recount` or seed sets them correctly).
- DEMO-EC-09 Demo slug: `demo` is a reserved slug (ORG-EC-01) → **[demo org slug — OQ-76]**
- DEMO-EC-10 Moderation API calls from demo content count against the OpenAI budget; normal rate limits apply.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| One-click demo login | ✓ | ✓ (switches account) | ✓ | ✓ | ✓ | ✓ |
| Demo session: triage, settings except blocked | — | — | — | OQ-73 | OQ-73 | OQ-73 |
| Demo session: email, invite, billing-like, delete | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |

## Data
- Write: everything in the demo org (via seed/reset), demo user `user`/`session`.
- Read: `organization.is_demo` in every guarded action.
- Migrations: none (uses `is_demo`); seed script.

## UI states
"Try the demo" button (loading), banner, blocked-action message ("Disabled in the shared demo"). Design pending.

## Notifications / jobs / rate limits
- Job: nightly demo reset (Inngest cron), idempotent.
- Email: suppressed for the demo org.

## Open questions
OQ-73 … OQ-76.
