# MEMBER — Members, roles, invites
Status: ready · Slice: M1.3 (role model and checks ship in M1.1 with ORG) · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0002](../adr/0002-better-auth-for-authentication-and-organizations.md)
Sources: m1-scope §0, §1, §2.2, §2.12, §2.13, §3 · prd §1 · data-model (member, invitation)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an Owner or Admin, I want to invite teammates by email with a role so that they can triage feedback with me.
As an Owner, I want the org to always have an Owner so that it can never become unmanageable.

## Scope
In: canonical role → capability matrix (used by every spec), invite by email with role, accept invite, invite expiry, members list, change role, remove member, leave org, ownership transfer (via promote + demote), last-Owner protection.
Out: org creation (ORG) · end-user bans (INBOX) · demo restrictions beyond "cannot invite" (DEMO) · SSO / SCIM.

## Role capabilities (canonical)
From prd §1. Contradictions with m1-scope §2.2/§2.8 are in OQ-20 (decided 2026-12-20) and OQ-21 (still proposed).
| Capability | Member | Admin | Owner |
|---|---|---|---|
| See inbox incl. pending/hidden | ✓ | ✓ | ✓ |
| Status, tags, official reply, merge | ✓ | ✓ | ✓ |
| Hide/approve/unhide content, ban end users (OQ-20, decided) | ✗ | ✓ | ✓ |
| Companies, org settings, moderation settings | ✗ | ✓ | ✓ |
| Changelog write/publish (OQ-64) | ? | ✓ | ✓ |
| Invite members (OQ-21) | ✗ | ✓ | ✓ |
| Grant/remove Admin or Owner role (OQ-21) | ✗ | ✗ | ✓ |
| Remove members | ✗ | ✓ (Members only, OQ-21) | ✓ |
| Delete org | ✗ | ✗ | ✓ |

## Acceptance criteria
- MEMBER-AC-01 Given an Owner/Admin, When they invite an email with a role, Then an `invitation` row (status pending, `expires_at = now + 7 days`, inviter) is created and an Inngest job sends the invite email with a link (the inviter isn't waiting for it; ADR-0011). **[decided — OQ-01]**
- MEMBER-AC-02 Given a pending, unexpired invite, When the invitee opens the link and is signed in with the invited email (or signs in/up with it via AUTH), Then a `member` row with the invited role is created and the invite becomes accepted.
- MEMBER-AC-03 Given an Owner/Admin, Then the members page lists members (name, email, role) and pending invites (email, role, expiry).
- MEMBER-AC-04 Given an authorized user (per matrix), When they change a member's role, Then the role is updated and takes effect on that member's next request.
- MEMBER-AC-05 Given an authorized user, When they remove a member, Then the `member` row is deleted; the person's global account, content and end-user profile remain.
- MEMBER-AC-06 Given a member who is not the last Owner, When they leave the org, Then their `member` row is deleted.
- MEMBER-AC-07 Given an Owner, When they promote another member to Owner, Then the org has several Owners and either can then step down (ownership transfer).
- MEMBER-AC-08 Given any member action, Then role checks follow the capability table above and are covered by unit tests (one per cell).
- MEMBER-AC-09 Given an Owner/Admin, When they revoke a pending invite, Then its link stops working. **[proposed — OQ-28]**

## Edge cases
- MEMBER-EC-01 Invite to an email that is already a member → error, no invitation created.
- MEMBER-EC-02 Invite accepted while signed in with a different email → rejected; message shows which email the invite is for (masked is fine) and offers sign-out.
- MEMBER-EC-03 Last Owner tries to leave, be demoted or be removed → rejected with "transfer ownership first".
- MEMBER-EC-04 Member removed or demoted while their session is open → next server action/page fails or reflects the new role (checks on every request, ORG-AC-06).
- MEMBER-EC-05 Expired invite link → "invite expired, ask for a new one"; no membership created.
- MEMBER-EC-06 Second invite to an email with a pending invite → **[refresh/resend vs error — OQ-28]**
- MEMBER-EC-07 Emails compared case-insensitively (invite to `Ana@x.com`, sign-in as `ana@x.com` → accepted).
- MEMBER-EC-08 Demo session cannot invite members (server-side rejection, DEMO).
- MEMBER-EC-09 Two Owners demote each other concurrently → at least one Owner remains (check inside a transaction / row lock).
- MEMBER-EC-10 Invite link used twice → second use shows "already accepted".
- MEMBER-EC-11 Invite link for an org that was deleted → 404 / "invite no longer valid".
- MEMBER-EC-12 Admin tries to grant Admin/Owner or remove an Admin/Owner → rejected (per OQ-21 resolution).

## Permissions
See the capability table. Anonymous, end users and banned users can only open an invite link (and must sign in to accept).

## Data
- Write: `member`, `invitation` (Better Auth organization plugin).
- Read: `user.email` for invite matching.
- Migrations: none beyond M1.1 Better Auth tables.

## UI states
Members page: list, empty invites state, invite dialog (email, role) with loading/error, role dropdown (disabled where not permitted, with reason), remove/leave confirm dialogs, "transfer ownership first" error. Invite landing page: valid / expired / wrong account / already accepted. Design pending.

## Notifications / jobs / rate limits
- Invite email (Resend) sent from an Inngest job (`step.run`, idempotency key per invitation id); never sent from the demo org.
- No rate limit specified for invites.

## Open questions
OQ-20, OQ-21, OQ-28, OQ-64 (OQ-01 decided).
