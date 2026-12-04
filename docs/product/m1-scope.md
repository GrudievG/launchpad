# Launchpad — M1 scope, acceptance criteria, edge cases (v0.2)

Status: decisions in §1 confirmed by Gleb on 2026-12-02. Companion to prd.md. M1 = no AI except the moderation API.
Small items still marked **[default]** in §2 are Claude's proposals; change them freely during implementation.

## 0. Slices (each ends deployed to production)
| Slice | Content | Rough effort at ~20 h/week (unverified) |
|---|---|---|
| M1.1 Skeleton | Next.js app, DB + migrations in CI, auth (magic link, GitHub, Google), org creation, roles, deploy, CI (lint, typecheck, tests) | ~1 week |
| M1.2 Public board | Posts, voting (optimistic), comments, moderation, post page, SEO basics | ~1 week |
| M1.3 Admin | Inbox, statuses, merge, tags, official reply, roadmap, companies, members/invites | ~1 week |
| M1.4 Ship loop | Changelog, email notifications (job queue), demo org + reset, account and org deletion, polish (a11y, OG images) | ~1 week |

## 1. Confirmed decisions
- Statuses are **fixed** in M1: Open, Under review, Planned, In progress, Shipped, Closed (+ internal `merged`). Roadmap columns = Planned / In progress / Shipped (Shipped shows last 90 days).
- Roles: Owner, Admin, Member (see PRD §1). At least one Owner must always exist.
- Identity: one global `users` table (auth). Workspace membership and end-user profile are per-org rows. The same person can be an Acme admin and a Beta Corp customer. Bans and company links are per org.
- Merge: votes and subscribers move to the target (deduped per user); the source becomes `merged`, read-only, its URL redirects to the target; the target shows a collapsed "Merged from" block with the source text and comments. Unmerge not in M1, but `merged_into_id` keeps it possible.
- Notifications in M1: status change and official reply → voters + subscribers; changelog published → voters of linked posts. Each email has one-click unsubscribe. Per-user email preference (all / none).
- Demo: shared demo org, writable by the demo admin login, reset nightly by a scheduled job. Demo session cannot send real emails, invite members, change billing-like settings, or delete the org.
- Account deletion = **anonymize, not erase**: posts and comments stay, shown as "Deleted user"; votes are kept with `user_id = NULL` and company link removed (vote still counts, adds $0 MRR weight); memberships, end-user profiles and subscriptions removed. Rationale: the demand signal stays honest, data is no longer linked to a person. Note: Postgres treats NULLs as distinct in unique constraints, so the one-vote-per-user rule doesn't cover anonymized rows (fine, they can't vote again). Last Owner must transfer ownership or delete the org first. Write an ADR for this.
- Org slug is immutable after creation in M1 (no redirect table needed).
- Comments are flat (no threads) in M1; official admin reply is pinned on top.

## 2. Features, acceptance criteria, edge cases

### 2.1 Auth and accounts (M1.1)
Acceptance:
- Sign in with email magic link, GitHub, or Google. Same verified email across methods = same account.
- After sign-in, user returns to the page they came from (and pending draft is submitted, see 2.3).
Edge cases:
- Magic link opened in another browser/device → still signs in on that device; original tab updates on refresh.
- Link expired or already used → clear message + "send a new link".
- GitHub account with private or unverified email → only link to an existing account if the provider says the email is verified; otherwise ask for email.
- OAuth login whose email matches an existing magic-link account → link automatically only for verified emails (account takeover risk otherwise).
- User changes email → re-run company auto-linking (2.6).
- Rate-limit magic-link requests per email and per IP (email bombing).

### 2.2 Organizations, members, roles (M1.1, invites in M1.3)
Acceptance:
- Creating an org makes the creator Owner and creates the default board.
- Owner/Admin invite members by email with a role; invite link expires (7 days).
Edge cases:
- Reserved slugs (`admin`, `api`, `login`, `app`, `_next`, `demo`, …) and profanity rejected; slug unique, lowercase, a–z0–9 and `-`.
- Invite sent to someone already a member → error, no duplicate.
- Invite accepted with a different signed-in email → reject, show which email it was for.
- Last Owner cannot leave or be demoted.
- Member removed while their session is open → next server action fails authorization (permissions are checked on every request, not cached in the session only).
- Cross-tenant access: `/acme/p/<id>` where the post belongs to another org → 404. Public IDs are random (nanoid), not serial.

### 2.3 Posts (M1.2)
Acceptance:
- Logged-out visitor can read the board and type an idea; on submit, they sign in, then the draft (kept in localStorage) is submitted automatically.
- Author's vote is added on creation.
- Board lists posts sorted by Top (votes) / New [default; Trending later]; filter by status.
Edge cases:
- Double submit (double click, retry after network error) → idempotency key per draft; one post created.
- Empty or whitespace title; title max 120 chars, body max 5,000 [default].
- Body is Markdown rendered with sanitization; no raw HTML (XSS).
- Author edits after publish → re-moderated; edits locked once the post has a status other than Open or an official reply [default].
- Author deletes own post → allowed only while they are the only voter; otherwise admin-only hide [default].
- Pending/hidden posts: 404 for others, `noindex`; author sees "Under review".
- Draft in localStorage for org A must not appear on org B's board (key by org slug).

### 2.4 Voting (M1.2)
Acceptance:
- One click toggles vote; UI updates instantly (`useOptimistic`) and rolls back with a toast on failure.
Edge cases:
- Race / double click → DB unique constraint (post_id, user_id) + upsert; never double-counted.
- Vote count: denormalized `vote_count` column updated in the same transaction as the vote row (fast sort) — or computed; decide in data model. Needs a repair script either way.
- Anonymized votes (deleted accounts) still count; excluded from MRR weighting.
- Voting disabled on Closed, Shipped and merged posts [default].
- Banned end users cannot vote; existing votes stay [default].
- Rate limit votes per user (e.g. 30/min) to stop scripted toggling.

### 2.5 Comments (M1.2)
Acceptance: flat list, newest last; official reply (members only) pinned with a badge.
Edge cases: moderation same as posts; deleted comment shows "[deleted]" placeholder [default]; editing re-moderates; comments disabled on merged posts.

### 2.6 Companies and customer attributes (M1.3)
Acceptance:
- Admin creates/edits companies: name, email domains, plan, MRR (single currency per org, USD [default]).
- End users auto-link to a company by email domain; admin can override per user.
- Inbox can sort by vote count or by MRR-weighted score.
Edge cases:
- Free-mail domains (gmail.com, outlook.com, …) never auto-link.
- Same domain on two companies in one org → unique constraint, error.
- Company created after users already exist → background job links existing users.
- Company deleted → users unlinked, not deleted.
- Manual link must not be overwritten by domain auto-linking (`link_source = manual | domain`).

### 2.7 Moderation (M1.2) — see PRD §5
Extra edge cases:
- Moderation API timeout mid-request → post stored as pending, job retries with backoff; after N failures it stays pending for a human.
- Admin approves a post, author edits it → re-checked; if flagged, back to pending.
- Moderation mode switched from "approve every post" to "auto" → existing pending posts stay pending (no silent mass publish).

### 2.8 Admin inbox and triage (M1.3)
Acceptance:
- Members see all posts incl. pending/hidden; filter by status, tag, company, moderation state; sort by votes, MRR-weighted, newest.
- Change status (with optional public note), add tags, post official reply, merge, hide, ban user.
Edge cases:
- Two admins change the same post at once → last write wins, but status-change notifications are debounced (below).
- Status flipped back and forth quickly → notification job waits ~5 min and sends only if the final status differs from the one last notified.
- Merge A→B where B is already merged into C → resolve to C; merging a post into itself or creating a cycle is rejected.
- Merge where a user voted on both → one vote on target.

### 2.9 Roadmap (M1.3)
Derived view, no own data. Public, cached; revalidated when a status changes.

### 2.10 Changelog (M1.4)
Acceptance:
- Admin writes an entry (title, Markdown body), links posts, saves draft or publishes.
- Publishing offers "mark linked posts as Shipped" (checked by default) and emails voters of linked posts.
Edge cases:
- User voted on 3 linked posts → one email, not three (dedupe per entry).
- Entry edited after publishing → no new emails.
- Unpublish → hidden again; emails already sent stay sent.
- Public changelog page + RSS feed [default: cheap nice-to-have].

### 2.11 Email notifications (M1.4)
Acceptance: all emails sent from a background job, never inside the request.
Edge cases:
- Resend down / rate-limited → job retries with backoff; idempotency key per (user, event) so retries never double-send.
- Unsubscribed or banned users and deleted accounts get nothing.
- Dev and preview environments never send real email (sink / Resend test mode).
- One-click unsubscribe (`List-Unsubscribe` header) works without login.

### 2.12 Demo org (M1.4)
Edge cases: two reviewers editing at once see each other's changes (acceptable, banner says "shared demo, resets nightly"); reset job is idempotent and re-runs the seed; demo user blocked from destructive and outbound actions (see §1).

### 2.13 Account and org deletion (M1.4)
- Account deletion: anonymize per §1; confirm by typing email; done in a background job.
- Org deletion: Owner only, confirm by typing the slug; hard delete with cascade in a background job; the slug becomes available again after deletion.

## 3. Cross-cutting rules
- **Every Server Action re-checks authentication, org membership and role.** Server Actions are public POST endpoints; hiding a button is not security.
- Every tenant query filtered by `organization_id` (consider RLS later).
- All user input validated with Zod on the server.
- Rate limits: auth, posting, voting, commenting.
- Accessibility: keyboard voting, focus states, labelled buttons; Lighthouse a11y ≥ 95.
- SEO: public board, post, roadmap and changelog pages indexable with OG images; admin and pending content `noindex`.
- Tests: unit (permissions, merge logic, moderation decision), integration (server actions against a test DB), Playwright e2e for the happy path of each slice.

## 4. Explicitly out of M1
Private boards, multiple boards in UI, custom statuses, threaded comments, digests, subdomains, custom domains, attachments, signed identify, unmerge, scheduled changelog, billing, all AI features except moderation.

## Glossary
- **MRR** — Monthly Recurring Revenue: how much a customer company pays per month for its subscription. Used to weight votes ("what do our biggest payers want?").
- **ADR** — Architecture Decision Record: a short markdown file (context, options, decision, consequences) explaining one technical choice. Kept in `docs/adr/` in the repo.
