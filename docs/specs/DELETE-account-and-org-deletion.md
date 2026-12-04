# DELETE — Account and org deletion
Status: ready · Slice: M1.4 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md), [ADR-0005](../adr/0005-inngest-for-background-jobs.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §1, §2.13 · prd §8 · data-model (key decision 4, FK rules) · ADR-0008

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a user, I want to delete my account so that my data is no longer linked to me, while the teams I gave feedback to keep an honest demand signal.
As an Owner, I want to delete my organization and all its data.

## Scope
In: account deletion (anonymize per ADR-0008) with typed-email confirmation and background job; last-Owner guard; org deletion (Owner only) with typed-slug confirmation, hard delete with cascade in a background job; slug released.
Out: data export · undo / grace period · demo account/org (blocked, DEMO).

## Acceptance criteria
- DELETE-AC-01 Given a signed-in user, When they request account deletion and type their email exactly, Then a background job runs and, on completion: posts and comments keep content with author NULL ("Deleted user"); votes stay with `user_id = NULL`; sessions, accounts (login methods), memberships, end-user profiles (incl. company link) and subscriptions are deleted; the `user` row is deleted.
- DELETE-AC-02 Given the deletion request is accepted, Then the user is signed out immediately (sessions revoked before or as the first job step) and cannot act while the job runs. **[proposed — OQ-78]**
- DELETE-AC-03 Given the user is the last Owner of any org, When they request deletion, Then it is rejected and the blocking orgs are listed with "transfer ownership or delete the org first".
- DELETE-AC-04 Given an Owner, When they request org deletion and type the slug exactly, Then a background job hard-deletes the org and all tenant data (cascade), and the slug becomes available again.
- DELETE-AC-05 Given anonymization finished, Then every affected post's `vote_count` is unchanged, and those votes add $0 to MRR weighting.
- DELETE-AC-06 Given the jobs, Then each runs in `step.run()` steps, is idempotent, and can be retried safely from any partial state.

## Edge cases
- DELETE-EC-01 Typed email/slug does not match → nothing happens.
- DELETE-EC-02 User signs up again with the same email → a new account; old content is not re-linked (AUTH-EC-09).
- DELETE-EC-03 User is one of several Owners → allowed; their membership is removed.
- DELETE-EC-04 Notification job running for a user being deleted → sends nothing (NOTIFY-EC-02); `email_deliveries.user_id` becomes NULL.
- DELETE-EC-05 Org requested for deletion but job not finished → **[org still reachable? needs a "deleting" state not in the data model — OQ-77]**
- DELETE-EC-06 Org deletion with pending Inngest jobs for that org (notifications, moderation re-checks, re-link) → those jobs end without error.
- DELETE-EC-07 Sessions with `active_organization_id` = deleted org → treated as no active org (ORG-EC-09).
- DELETE-EC-08 Users whose only link was the deleted org keep their global account.
- DELETE-EC-09 Demo user / demo org → deletion rejected (DEMO-AC-05, DEMO-EC-07).
- DELETE-EC-10 Deleted user's pending posts stay pending; their anonymized authorship is shown as "Deleted user" in the inbox.
- DELETE-EC-11 FK behaviour for rows referencing the user not covered by ADR-0008 (`invitation.inviter_id`, `changelog_entries.author_id`, `post_status_changes.changed_by`) → set NULL, never block deletion. **[OQ-79]**
- DELETE-EC-12 Fresh authentication required before deletion? **[OQ-78]**
- DELETE-EC-13 Account deletion requested twice → second request is a no-op while the first job runs.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Delete own account | ✗ | ✓ | ✓ | ✓ | ✓ | ✓ unless last Owner |
| Delete org | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |

## Data
- Account: delete `session`, `account`, `member`, `end_user_profiles`, `post_subscriptions`, `user`; SET NULL on `posts.author_id`, `comments.author_id`, `votes.user_id`, `changelog_entries.author_id`, `post_status_changes.changed_by`, `email_deliveries.user_id`.
- Org: CASCADE from `organization` to all tenant tables, incl. Better Auth `member`, `invitation`.
- Migrations: FK rules are set in each table's migration; possible org "deleting" flag (OQ-77 — would be a data-model change, ask first).

## UI states
Account settings: "Delete account" → dialog with consequences, email input, disabled until it matches, last-Owner error listing orgs, "deletion in progress" → signed out page. Org settings (Owner): "Delete organization" → dialog, slug input, in-progress state. Design pending.

## Notifications / jobs / rate limits
- Jobs: `account/delete`, `org/delete` (Inngest, idempotent steps).
- Confirmation email after deletion: not in docs (no email specified).

## Open questions
OQ-77 … OQ-79.
