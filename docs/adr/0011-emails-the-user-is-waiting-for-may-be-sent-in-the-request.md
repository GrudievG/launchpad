# ADR-0011: Emails the user is waiting for may be sent in the request

Status: Accepted · Date: 2026-12-04

## Context
The rule (CLAUDE.md, m1-scope §2.11, ADR-0005) is that every email is sent from an Inngest job, never inside a request. Better Auth's magic-link plugin calls a synchronous `sendMagicLink` callback, and the user is on a "check your email" screen waiting for that email. Routing it through Inngest adds latency and makes sign-in depend on the job runner. See OQ-01 in docs/specs/OPEN-QUESTIONS.md.

## Decision
Emails the user is actively waiting for may be sent inside the request, through the email adapter (`src/server/adapters/`). In M1 this covers only the magic-link email. Every other email, including member invites (the inviter isn't waiting for it), is sent from an Inngest job inside `step.run()` with an idempotency key.

## Alternatives
Enqueue an Inngest event from the callback (keeps one rule for all email, but slower sign-in and an extra failure point). Exempt all transactional email including invites (not needed: nobody waits for an invite).

## Consequences
Magic-link sending has no automatic retry; the user retries with "send a new link", which is rate-limited (AUTH-EC-06). The request fails visibly if Resend is down. Dev and preview environments still never send real email (AUTH-AC-10). New exceptions need their own ADR.
