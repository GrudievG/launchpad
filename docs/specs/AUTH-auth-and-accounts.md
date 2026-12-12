# AUTH — Auth and accounts
Status: done · Slice: M1.1 · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-04-m1.1-skeleton-design.md) · plan [plan](../superpowers/plans/2026-12-04-m1.1-skeleton.md) · PR(s) [#2](https://github.com/GrudievG/launchpad/pull/2), [#3](https://github.com/GrudievG/launchpad/pull/3), release [#5](https://github.com/GrudievG/launchpad/pull/5) · related ADRs: [ADR-0011](../adr/0011-emails-the-user-is-waiting-for-may-be-sent-in-the-request.md), [ADR-0002](../adr/0002-better-auth-for-authentication-and-organizations.md), [ADR-0006](../adr/0006-upstash-redis-for-rate-limiting.md), [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md)
Sources: m1-scope §1, §2.1, §2.11, §3 · prd §1 · data-model (Better Auth tables) · kickoff §7

Items tagged **[decided — OQ-xx]** were not in the product docs and were decided on 2026-12-04 (see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md)). Items marked **Deferred** are not in M1 and need no test.

## Problem / user story
As a visitor (future end user or workspace member), I want to sign in with an email magic link, GitHub or Google so that I can post, vote, comment or manage a workspace with one account across all organizations.

## Scope
In: magic-link sign-in, GitHub OAuth, Google OAuth, account linking by verified email, return-to-origin after sign-in, sign-out, `requireUser` guard for Server Actions, rate limiting of magic-link requests, dev/preview magic-link sink.
Out: org creation, roles and invites (ORG, MEMBER) · demo one-click login (DEMO) · account deletion (DELETE) · submitting the pending post draft after sign-in (POST — AUTH only guarantees the return) · display-name moderation (MOD) · signed identify / SSO (IDENTIFY) · passwords, 2FA, other providers.

## Acceptance criteria
- AUTH-AC-01 Given a signed-out visitor, When they submit a valid email on the sign-in form, Then a single-use, expiring magic link is sent to that email in the request through the email adapter (ADR-0011) and the page shows a "check your email" state. **[decided — OQ-01]**
- AUTH-AC-02 Given a valid unused magic link, When it is opened, Then the browser that opened it is signed in; if no `user` with that email exists one is created with `email_verified = true`.
- AUTH-AC-03 Given a signed-out visitor, When they complete GitHub OAuth, Then they are signed in (user created on first sign-in).
- AUTH-AC-04 Given a signed-out visitor, When they complete Google OAuth, Then they are signed in (user created on first sign-in).
- AUTH-AC-05 Given an existing user, When they sign in with another method whose email is the same **and verified**, Then the same `user` row is used and a new `account` row is linked (one person = one account).
- AUTH-AC-06 Given a visitor who started sign-in from page X, When sign-in completes (any method, including magic link opened in the same browser), Then they land back on page X.
- AUTH-AC-07 Given a signed-in user, When they sign out, Then their session is ended and they are shown as signed out on the next request.
- AUTH-AC-08 Given a user signs in for the first time, Then only global identity is created (`user` and `session`, plus an `account` row for OAuth methods — magic link creates none); no `member` or `end_user_profiles` rows are created (those are created by ORG/MEMBER or lazily on first post/vote/comment in an org).
- AUTH-AC-09 Given an unauthenticated request to any Server Action that requires a user, Then it is rejected before validation or business logic runs (`requireUser`), regardless of what the UI shows.
- AUTH-AC-10 Given the dev or preview environment, When a magic link is requested, Then no real email is sent; in dev the link is logged to the server console (kickoff §7), in preview it goes to a sink / Resend test mode.

## Edge cases
- AUTH-EC-01 Magic link requested in browser A, opened in browser/device B → only B is signed in; refreshing A still shows it signed out (unless the link was opened in another tab of A). No cross-device session transfer. **[decided — OQ-02]**
- AUTH-EC-02 Magic link expired or already used → clear message ("this link has expired / was already used") and a "send a new link" action prefilled with the email if known.
- AUTH-EC-03 GitHub sign-in where the provider returns no verified email (Better Auth requests the `user:email` scope) → sign-in refused with "Your GitHub account has no verified email. Add one on GitHub or sign in with an email link." No user or account row is created. **[decided — OQ-03]**
- AUTH-EC-04 OAuth sign-in whose email matches an existing account → linked automatically only if the provider marks the email verified; otherwise sign-in is refused with "Sign in with your email link first, then connect GitHub/Google." and no separate account is created (account-takeover protection). **[decided — OQ-04]**
- AUTH-EC-05 **Deferred (not in M1, no test).** There is no email change in M1. When it is added: company auto-linking (COMPANY) re-runs for that user in every org where they have an end-user profile; links with `company_link_source = manual` are left untouched. **[decided — OQ-05]**
- AUTH-EC-06 Magic-link requests are rate-limited to 3 per email per 15 min and 10 per IP per hour (email-bombing protection); over the limit → request rejected with a "too many requests, try again later" message and no email sent. **[decided — OQ-06]**
- AUTH-EC-07 Rate limiter (Upstash) unavailable → magic-link request fails closed (rejected), per ADR-0006.
- AUTH-EC-08 Return-to target that is not a same-origin relative path (absolute URL, `//host`, other scheme) → ignored; user lands on the org board they started from, or `/`. **[decided — OQ-07]**
- AUTH-EC-09 Sign-in with the email of a previously deleted (anonymized) account → a brand-new `user` is created; the old posts/comments/votes stay "Deleted user" and are not re-linked (ADR-0008).
- AUTH-EC-10 Banned end user signs in → sign-in succeeds; bans are per org and enforced by the actions they block (POST, VOTE, COMMENT), not by AUTH.
- AUTH-EC-11 Magic-link request for an email with no account → identical response to an existing account (no account enumeration). **[decided — OQ-08]**
- AUTH-EC-12 OAuth sign-in (any provider) whose provider email is not verified and that would create a new user → refused, no rows created, redirect to `/login?error=<code>` with a generic sign-in-failed message. Prevents claiming an address before its owner. **[decided — Gleb 2026-12-08]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| Request magic link / start OAuth | ✓ | — (already signed in) | ✓ (ban is per org) | — | — | — |
| Sign out | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Call a `requireUser` Server Action | ✗ (AUTH-AC-09) | ✓ | depends on action | ✓ | ✓ | ✓ |

## Data
Read/write: Better Auth tables `user`, `session`, `account`, `verification` (generated by Better Auth CLI, see data-model). `session.active_organization_id` exists but is set by ORG.
Migrations: initial Better Auth schema (part of M1.1 skeleton). No domain tables.
No reads of domain tables in M1 (EC-05 deferred).

## UI states
- Sign-in page: email field + "Continue with GitHub" + "Continue with Google".
- Loading: submit button busy, providers disabled while a request is in flight.
- Success: "Check your email for a sign-in link to <email>" + resend (rate-limited).
- Errors: invalid email (inline) · rate limited · expired/used link (EC-02) · OAuth cancelled or provider error · no verified GitHub email (EC-03) · unverified OAuth email matching an existing account (EC-04).
- Signed-in header: user menu with sign out.
- Design: not yet designed (UI design session follows M1.1, kickoff §9).

## Notifications / jobs / rate limits
- Email: magic-link email sent in the request via the email adapter (Resend) — documented exception, ADR-0011.
- Rate limits: magic-link 3/email/15 min and 10/IP/hour (Upstash, fail closed). OAuth callbacks: none specified.
- Jobs: none in M1 (EC-05 deferred).

## Open questions
None open. OQ-01 … OQ-08 decided 2026-12-04 — see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md#auth).
