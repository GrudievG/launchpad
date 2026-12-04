# IDENTIFY — Signed identify (SSO redirect)
Status: draft · Slice: TBD (prd §9 "slot TBD") · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: —
Sources: prd §6, §9 · m1-scope §4 (out of M1) · data-model (companies.source/external_id, "Added in later milestones")

## Goal
A customer's own app signs the user in to its Launchpad board via a redirect with a short-lived signed token, passing identity and company attributes (plan, MRR) so that end users don't need a separate login and company data stays current.

## Rough scope
- Per-org identify secret (`organization.identify_secret`, encrypted) + rotation table.
- Short-lived JWT, replay protection (jti store), clock-skew tolerance.
- Upsert of user, end-user profile and company (`source = identify`, `external_id`); identify-provided links presumably win over domain links.

## Dependencies
AUTH, COMPANY, ORG settings; Upstash or DB for replay protection.

## Open questions
- Milestone slot (prd §9: TBD).
- Account linking: identify email matches an existing Launchpad account — trust the customer's email verification?
- Precedence between `identify`, `manual` and `domain` company links.
- Secret rotation UX and grace period for the old secret.
- Can identified users sign out / sign in normally later?
