# ORG — Organizations, slugs, default board, tenant guard
Status: done · Slice: M1.1 · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-04-m1.1-skeleton-design.md) · plan [plan](../superpowers/plans/2026-12-04-m1.1-skeleton.md) · PR(s) [#2](https://github.com/GrudievG/launchpad/pull/2), [#3](https://github.com/GrudievG/launchpad/pull/3), release [#5](https://github.com/GrudievG/launchpad/pull/5) · related ADRs: [ADR-0002](../adr/0002-better-auth-for-authentication-and-organizations.md), [ADR-0009](../adr/0009-multi-tenancy-shared-tables-organization-id-everywhere.md)
Sources: m1-scope §0, §1, §2.2, §3 · prd §1, §2, §3 · data-model (organization, member, boards, conventions) · kickoff §7

Items tagged **[decided — OQ-xx]** were not in the product docs and were decided on 2026-12-04 (see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md)).

## Problem / user story
As a signed-in person, I want to create an organization with its own public board at `/{orgSlug}` so that my customers have one place to send feedback.
As a workspace member, I want every admin page and action scoped to my organization so that no other tenant can see or touch our data.

## Scope
In: create org (name, slug), edit org name, slug rules, creator = Owner, default board, org switcher / active org, `requireMember(org, minRole)` guard, tenant resolution from slug, cross-tenant 404, org defaults (moderation mode, blocklist, is_demo), public id generation helper.
Out: invites, role changes, leaving, ownership transfer (MEMBER) · moderation settings UI (MOD) · org deletion (DELETE) · multiple boards in UI, subdomains, custom domains, slug change (out of M1).

## Acceptance criteria
- ORG-AC-01 Given a signed-in user, When they submit an org name and a valid slug, Then in one transaction an `organization` row, a `member` row with role `owner` for them, and one `boards` row with `is_default = true`, name "Feedback", slug `feedback` are created (board slug not used in URLs in M1). **[decided — OQ-25]**
- ORG-AC-02 Given org creation succeeds, Then the session's `active_organization_id` is set to the new org and the user lands in that org's admin area at `/admin/{orgSlug}`. **[decided — OQ-23]**
- ORG-AC-03 Given a new org, Then it has `moderation_mode = auto`, empty `word_blocklist`, `is_demo = false`.
- ORG-AC-04 Given any visitor, When they open `/{orgSlug}`, Then the org's default board is shown (content per POST).
- ORG-AC-05 Given a user who is a member of several orgs, Then an org switcher lists exactly those orgs, and choosing one sets `active_organization_id` and opens `/admin/{orgSlug}`. Admin URLs always carry the org slug; the session's active org is only a default for where to land.
- ORG-AC-06 Given any member-only Server Action or admin page, Then `requireMember(org, minRole)` loads membership and role from the DB on every request (never only from the session), and rejects when missing or insufficient.
- ORG-AC-07 Given an org exists, Then there is no UI or action to change its slug (immutable in M1).
- ORG-AC-08 Given a post or changelog entry is created, Then its `public_id` is a random 10-char nanoid (never sequential); internal ids are UUID v7.
- ORG-AC-09 Given any tenant query, Then it goes through the `src/server/db` tenant helpers that require `organization_id`; a unit/integration test proves a query without org scope cannot be built through the helper.
- ORG-AC-10 Given an Admin/Owner, When they change the org name, Then the name is updated; slug and logo cannot be changed (logo is out of M1). **[decided — OQ-25]**
- ORG-AC-11 Given the app's routes, Then an automated test lists every first URL segment served from `src/app` — top-level folders, plus the top-level folders inside route groups like `(public)`/`(app)`; dynamic segments like `[orgSlug]` and private `_folders` are skipped — and fails if any of them is missing from the reserved-slug list. The same test lists root-level Next.js metadata files (`icon*`, `apple-icon*`, `opengraph-image*`, `twitter-image*`, static or generated — generated ones are served at an extensionless URL such as `/icon`; extension and numeric suffix stripped) and fails if that name is not reserved. **[decided — OQ-81]** This stops a new top-level route from clashing with an existing or future org slug.
- ORG-AC-12 Given a demo session (user signed in through the one-click demo login), When it calls the create-org action, Then the server rejects it ("Disabled in the shared demo"); the create-org entry point is hidden in the demo UI. Same rule as DEMO-AC-07.

## Edge cases
- ORG-EC-01 Reserved slugs rejected with a clear message: every top-level route segment of the app plus `admin api app login logout signup auth demo docs help settings static assets www mail support status blog pricing terms privacy`, plus the Next.js metadata routes `icon apple-icon opengraph-image twitter-image`. **[decided — OQ-22, OQ-81]**
- ORG-EC-02 Profanity in slug rejected, using a small open-source word list bundled in code. **[decided — OQ-22]**
- ORG-EC-03 Slug must be 3–40 chars of lowercase `a–z`, `0–9`, `-`, with no leading, trailing or double `-`; anything else is rejected server-side, never silently rewritten (the client only suggests a slug from the name). **[decided — OQ-22, OQ-26]**
- ORG-EC-04 Slug already taken (including a race between two creators) → DB unique constraint wins; the loser sees "slug taken", no partial org/member/board rows remain.
- ORG-EC-05 Unknown slug → not-found page (`noindex`; the HTTP status may be 200 because pages stream — ADR-0012).
- ORG-EC-06 `/acme/p/<id>` where the post belongs to another org → not-found page (same as non-existent; ADR-0012), never a redirect to the other org.
- ORG-EC-07 Signed-in non-member opens an org's admin URL or calls a member action → rejected; the page shows the same not-found page as an unknown org (`noindex`; HTTP status may be 200 under streaming — ADR-0012) and the action returns `not_found`. **[decided — OQ-24]** **[decided — Gleb 2026-12-09, ADR-0012]**
- ORG-EC-08 Member removed while their session is open → next request/action fails `requireMember` (AC-06).
- ORG-EC-09 Session's `active_organization_id` points to an org the user is no longer a member of (removed, org deleted) → treated as no active org; switcher shows remaining orgs.
- ORG-EC-10 Slug of a deleted org becomes available again (DELETE).
- ORG-EC-11 More than 5 org creations by one user in a day → rejected with "too many organizations created today"; no cap on total orgs. **[decided — OQ-27]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| View public board `/{orgSlug}` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create org | ✗ (sign in) | ✓ | ✓ (ban is per org) | ✓ | ✓ | ✓ |
| Create org from a demo session | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (ORG-AC-12) |
| Open admin area of the org | ✗ | ✗ (404) | ✗ | ✓ | ✓ | ✓ |
| Edit org name | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| Change slug | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ (immutable) |
Logo: out of M1 (needs file storage, decided in M3).

## Data
- Write: `organization` (name; + extra fields `moderation_mode`, `word_blocklist`, `is_demo`), `member`, `boards`, `session.active_organization_id`.
- Read: `member` on every member request.
- Migrations: Better Auth organization tables + extra fields; `boards` table; enums `moderation_mode`, `member_role` (text in Better Auth, validated in code). Part of M1.1.

## UI states
- Create-org form: name, slug (suggested from the name: lowercased, spaces → `-`; editable), live availability/format hint; submit loading; errors: invalid, reserved, profanity, taken, rate limited.
- Org settings (Admin/Owner): name field.
- Empty state for a user with no orgs: "Create your organization".
- Org switcher in admin header.
- Public board shell for a brand-new org: empty board ("No ideas yet — be the first").
- Design: pending (UI design session).

## Notifications / jobs / rate limits
Rate limit: org creation 5 per user per day (Upstash). No jobs, no emails.

## Open questions
None open. OQ-22 … OQ-27 decided 2026-12-04 — see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md#org).
