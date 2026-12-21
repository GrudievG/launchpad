# Open questions — feature specs

Places where docs/product/* and docs/adr/* are ambiguous, silent, or contradict each other. Specs reference these IDs instead of guessing.
Each entry: sources · question · proposed answer (Claude's suggestion, **not decided**) · blocks.
When answered: write the decision here, update the affected spec(s), and mark the entry ✅.
Covers M1 specs only; questions for draft stubs (DUP, ASK, IMPORT, GHDRAFT, TRIAGE, MCP, IDENTIFY) live in each stub until it is deepened.

## AUTH

### ✅ OQ-01 Magic-link email: inside the request or in a background job? (contradiction)
- **Decision (2026-12-04):** Magic-link emails are sent in the request through the email adapter (the user is waiting for them). Exception recorded in CLAUDE.md and [ADR-0011](../adr/0011-emails-the-user-is-waiting-for-may-be-sent-in-the-request.md). Invite emails go through Inngest (the admin isn't waiting).
- Sources: CLAUDE.md "Never send email inside a request"; m1-scope §2.11 "all emails sent from a background job"; kickoff §7 step 5 "magic link (Resend adapter; dev logs link to console)" with Better Auth's synchronous `sendMagicLink` callback.
- Question: does the "never in a request" rule apply to magic-link emails?
- Proposed: exempt transactional auth emails (magic link, and later invite emails?) — user is waiting for it, and an Inngest hop adds latency and a failure point. Record the exception in CLAUDE.md / an ADR. Alternative: enqueue an Inngest event from the callback.
- Blocks: AUTH (M1.1), MEMBER invites.

### ✅ OQ-02 "Original tab updates on refresh" (ambiguous)
- **Decision (2026-12-04):** Only the device that opens the link is signed in. No cross-device session transfer in M1.
- Sources: m1-scope §2.1 "Magic link opened in another browser/device → still signs in on that device; original tab updates on refresh."
- Question: should the original browser become signed in when the link is opened on another device (needs a polling / cross-device session flow), or does it just mean "nothing breaks"?
- Proposed: only the device that opens the link is signed in; the original tab, on refresh, still shows signed out (or signed in if the link was opened in the same browser in another tab). No cross-device session transfer in M1.
- Blocks: AUTH-EC-01.

### ✅ OQ-03 GitHub without a usable email: what happens after "ask for email"?
- **Decision (2026-12-04):** Refuse sign-in with "Your GitHub account has no verified email. Add one on GitHub or sign in with an email link." Better Auth requests the `user:email` scope, which usually returns verified private emails, so this is rare. No custom enter-email-then-link flow.
- Sources: m1-scope §2.1 "otherwise ask for email".
- Question: is the entered email verified (magic link) before the GitHub account is attached? Does Better Auth support this flow out of the box?
- Proposed: entered email must be verified by a magic link; only then is the GitHub `account` linked to that user.
- Blocks: AUTH-EC-03.

### ✅ OQ-04 OAuth email matches an existing account but is unverified
- **Decision (2026-12-04):** Refuse with "Sign in with your email link first, then connect GitHub/Google." No separate account is created.
- Sources: m1-scope §2.1 "link automatically only for verified emails".
- Question: refuse sign-in with a message ("sign in with your email link first, then connect GitHub"), or create a separate account? (A separate account conflicts with `user.email` being unique.)
- Proposed: refuse with that message.
- Blocks: AUTH-EC-04.

### ✅ OQ-05 Email change: is it an M1 feature?
- **Decision (2026-12-04):** No email change in M1. AUTH-EC-05 is marked Deferred: not in M1 and needs no test. The COMPANY re-link function is still built in M1.3.
- Sources: m1-scope §2.1 "User changes email → re-run company auto-linking"; no email-change UI listed anywhere in M1 scope.
- Question: is there an "change my email" flow in M1 (needs verification of the new address)? Or does "email change" only mean the provider-reported email changing?
- Proposed: M1 has no user-facing email change; the edge case is kept for when it is added. Either way the COMPANY re-link function is built in M1.3.
- Blocks: AUTH-EC-05, COMPANY.

### ✅ OQ-06 Magic-link rate limits
- **Decision (2026-12-04):** 3 per email per 15 min, 10 per IP per hour. Fails closed (ADR-0006).
- Sources: m1-scope §2.1, §3 (limits named, no numbers).
- Proposed: 3 per email per 15 min, 10 per IP per hour.
- Blocks: AUTH-EC-06.

### ✅ OQ-07 Return-to: same-origin only (not in docs)
- **Decision (2026-12-04):** Adopted: only same-origin relative paths are accepted; otherwise go to the org board the user started from, or `/`.
- Sources: m1-scope §2.1 "user returns to the page they came from".
- Proposed: accept only relative paths on our origin (no open redirect); otherwise go to `/` (or the org board the user started from).
- Blocks: AUTH-EC-08.

### ✅ OQ-08 No account enumeration on magic-link request (not in docs)
- **Decision (2026-12-04):** Adopted: identical response for known and unknown emails.
- Proposed: identical response for known and unknown emails.
- Blocks: AUTH-EC-11.

## VOTE

### ✅ OQ-09 Vote clicked while signed out: auto-apply after sign-in?
- **Decision (2026-12-20):** No auto-apply. A signed-out vote click sends the visitor to sign-in and back to the same page (AUTH-AC-06); they click vote again. No stored vote intent and no "Vote added" toast. Differs from the planning recommendation (sessionStorage auto-apply, which would also have lost the vote when the magic link opens a new tab).
- Sources: m1-scope §2.3 (only the post draft is auto-submitted after sign-in); prd §4 "all actions require an identified end user".
- Proposed: yes — remember the intended vote (post id) and apply it after return, like the draft. Alternative: just return to the page.
- Blocks: VOTE-AC-10.

### ✅ OQ-10 Unvote on Closed / Shipped / merged posts
- **Decision (2026-12-20):** Blocked. On Closed, Shipped and merged posts nobody can vote or unvote; counts freeze at the final state.
- Sources: m1-scope §2.4 "Voting disabled on Closed, Shipped and merged posts [default]".
- Question: does "voting disabled" also block removing a vote?
- Proposed: block both (counts freeze at the final state; merged posts have no own votes anyway after MERGE).
- Blocks: VOTE-EC-04.

### ✅ OQ-11 Can banned users unvote?
- **Decision (2026-12-20):** No. Banned users cannot vote or unvote (consistent with OQ-29); their existing votes stay and count.
- Sources: m1-scope §2.4 "Banned end users cannot vote; existing votes stay [default]".
- Proposed: no — banned users cannot change votes at all.
- Blocks: VOTE-EC-05.

### ✅ OQ-12 Author unvotes own post: subscription?
- **Decision (2026-12-20):** The author may unvote their own post and stays subscribed (authorship counts like commenting for the VOTE-AC-06 rule).
- Sources: prd §7 / kickoff "unvote removes the subscription unless the user commented"; subscribers include the author.
- Question: does the author lose their subscription when they unvote their own post? Can the author unvote at all?
- Proposed: author may unvote; author stays subscribed (authorship counts like commenting).
- Blocks: VOTE-AC-06, NOTIFY.

### ✅ OQ-13 `recount` schedule
- **Decision (2026-12-20):** `recount` is a CLI script (per org, idempotent) in M1.2; the nightly Inngest cron is added in M1.4 next to the demo reset.
- Sources: data-model key decision 2 "runs nightly or on demand"; m1-scope §2.4 "needs a repair script".
- Proposed: CLI script + nightly Inngest cron (same cron window as the demo reset, after it).
- Blocks: VOTE-AC-11.

### ✅ OQ-14 Vote rate limit value and Redis-down behaviour
- **Decision (2026-12-20):** 30 vote + unvote actions per user per minute. If Redis is down the vote action fails open: the limiter's error (incl. its 2 s timeout) is caught, sent to Sentry and the vote goes through; the `(post_id, user_id)` unique constraint keeps counts exact. Auth stays fail-closed (ADR-0006).
- Sources: m1-scope §2.4 "e.g. 30/min"; ADR-0006 defines fail-open for reads, fail-closed for auth only — votes are writes, not covered.
- Proposed: 30 vote+unvote actions per user per minute; fail open for votes (low risk, unique constraint protects integrity).
- Blocks: VOTE-EC-06; same question applies to posting/commenting (POST, COMMENT).

### ✅ OQ-15 Author toggling vote on own pending post
- **Decision (2026-12-20):** Nobody votes on pending or hidden posts (author and members included); the author's auto-vote exists from creation.
- Sources: m1-scope §2.3 (pending → 404 for others, author sees "Under review"); §2.4 silent.
- Proposed: no voting on non-published posts by anyone; the author's auto-vote just exists.
- Blocks: VOTE-EC-07.

### ✅ OQ-16 Re-subscribe after unsubscribe link
- **Decision (2026-12-20):** Yes. A new explicit action (vote, comment) re-subscribes the user after an unsubscribe; the per-org "none" preference still wins (NOTIFY, M1.4).
- Sources: data-model `post_subscriptions` "added when a user creates, votes on or comments on a post; removed on unsubscribe".
- Question: a user unsubscribed from a post via email and later votes/comments again — subscribe again?
- Proposed: yes for a new explicit action (vote after unvote, new comment) — it's a fresh signal; the per-org "none" preference still wins.
- Blocks: VOTE-EC-10, COMMENT, NOTIFY.

### ✅ OQ-17 Can workspace members vote/post/comment on their own org's board?
- **Decision (2026-12-20):** Yes. Owners, Admins and Members may post, vote and comment as end users on their own org's board; an `end_user_profiles` row is created lazily for them; their votes count normally (no company auto-link exception).
- Sources: prd §1 (end users post/vote/comment; members triage); data-model `end_user_profiles` "created lazily on first action" (doesn't exclude members); m1-scope §2.5 "official reply (members only)".
- Question: may an Owner/Admin/Member act as an end user on their own board? If yes, an `end_user_profiles` row is created for them — do their votes count and get MRR weight?
- Proposed: yes, they can vote like any end user (common in feedback tools, and needed for "post on behalf of a customer" later); profile created lazily; no company auto-link exception.
- Blocks: VOTE, POST, COMMENT permissions tables.

## Cross-cutting (found while reading all docs; will be referenced by later specs)

### OQ-18 Email preference: per user or per org? (contradiction)
- Sources: m1-scope §1 "Per-user email preference (all / none)"; prd §1 "email preference per org" and §7 "per-org preference all/none"; data-model `end_user_profiles.email_notifications` (per user per org).
- Question: per (user, org) as the data model says? Workspace members have no `end_user_profiles` row — where is their preference?
- Proposed: per (user, org) on `end_user_profiles`; members who subscribe to posts get a profile lazily (ties to OQ-17).
- Blocks: NOTIFY.

### ✅ OQ-19 "Under review" means two different things (naming collision)
- **Decision (2026-12-20):** The moderation states are labelled "Awaiting approval" (pending) and "Hidden"; "Under review" stays a post status only (DESIGN.md §8).
- Sources: m1-scope §1 status `Under review` (post_status `under_review`); m1-scope §2.3 and prd §5 "author sees 'Under review'" for moderation `pending`.
- Proposed: label the moderation state "Awaiting approval" (or "Pending moderation") in the UI.
- Blocks: POST, MOD, INBOX.

### ✅ OQ-20 Who can hide posts and ban users: Member or Admin? (contradiction)
- **Decision (2026-12-20):** Member = status, official replies, merge, tags. Admin/Owner additionally approve, hide, unhide, ban and change moderation settings. Members can see all held content. (The moderation actions themselves ship in M1.3, OQ-83.)
- Sources: prd §1 "Admin (settings, moderation, all content), Member (triage: status, replies, merge, tags)"; m1-scope §2.8 lists hide and ban among inbox actions for "Members" without role restriction.
- Proposed: Member = status, replies, merge, tags; Admin/Owner additionally hide, approve, ban (moderation).
- Blocks: INBOX, MOD, MERGE permissions.

### OQ-21 Who can invite members: Owner only, or Owner + Admin? (contradiction)
- Sources: prd §1 "Owner (members, org deletion, all settings)"; m1-scope §2.2 "Owner/Admin invite members".
- Further: can an Admin invite/promote someone to Owner or Admin?
- Proposed: Owner and Admin can invite; only Owner can grant or remove Owner/Admin roles.
- Blocks: MEMBER.

## ORG

### ✅ OQ-22 Reserved slugs, profanity list, slug length
- **Decision (2026-12-04):** Accepted as proposed: 3–40 chars, no leading/trailing/double `-`, the reserved list above (plus every top-level route segment), bundled open-source profanity list.
- Sources: m1-scope §2.2 ("`admin`, `api`, `login`, `app`, `_next`, `demo`, …"; profanity rejected; a–z0–9 and `-`).
- Notes: `_next` already fails the charset rule. Full list, profanity list source and min/max length are unspecified.
- Proposed: 3–40 chars, no leading/trailing/double `-`; reserved = every top-level route segment + `admin api app login logout signup auth demo docs help settings static assets www mail support status blog pricing terms privacy`; a small open-source profanity list in code.
- Blocks: ORG-EC-01…03.

### ✅ OQ-23 Admin URL shape
- **Decision (2026-12-04):** `/admin/{orgSlug}/…`.
- Sources: kickoff §1 `(app)/admin/` route group; prd §2 `/{orgSlug}` public routes. Not stated whether admin is `/admin/{orgSlug}`, `/admin` + active org, or `/{orgSlug}/admin`.
- Proposed: `/admin/{orgSlug}/…` (explicit org in URL, shareable links, no reliance on session active org).
- Blocks: ORG, reserved slugs.

### ✅ OQ-24 Non-member opening admin URL: 404 or 403?
- **Decision (2026-12-04):** 404.
- Proposed: 404 (doesn't reveal what exists), consistent with cross-tenant 404 in m1-scope §2.2.

### ✅ OQ-25 Default board name/slug; editing org name and other org settings
- **Decision (2026-12-04):** Default board name "Feedback", slug `feedback`. Admin/Owner can edit the org name only. Logo is out of M1 (needs file storage, provider decided in M3).
- Sources: m1-scope §2.2 "creates the default board" (no name); prd §1 Admin = settings. No list of org settings besides moderation (prd §5).
- Proposed: board name "Feedback", slug `feedback` (not shown in URLs in M1). Org name and logo editable by Admin/Owner.

### ✅ OQ-26 Slug input: normalize or reject?
- **Decision (2026-12-04):** The client suggests a slug from the name; the server validates strictly and rejects anything invalid (never rewrites).
- Proposed: suggest a slug from the name (lowercased, spaces → `-`); the server validates strictly and rejects anything not already valid.

### ✅ OQ-27 Limit on org creation per user (not in docs)
- **Decision (2026-12-04):** Upstash rate limit: 5 org creations per user per day. No hard cap.
- Proposed: rate limit (e.g. 5 orgs/day/user); no hard cap.

## MEMBER

### OQ-28 Duplicate pending invites, revoke, resend
- Sources: m1-scope §2.2 (only "already a member → error").
- Proposed: second invite to the same pending email refreshes expiry and resends; Owner/Admin can revoke pending invites.

## POST

### ✅ OQ-29 Does a ban block posting and commenting? (gap)
- **Decision (2026-12-20):** A per-org ban blocks posting, commenting, voting, unvoting, editing and deleting own content in that org; reading stays allowed; existing content and votes stay. Enforced in M1.2; the ban UI ships in M1.3 (until then bans exist only in data).
- Sources: m1-scope §2.4 bans block voting only; §2.8 "ban user"; §2.11 banned get no emails.
- Proposed: a per-org ban blocks posting, commenting, voting, editing and deleting own content in that org.
- Blocks: POST, COMMENT, VOTE.

### ✅ OQ-30 How is "author deletes own post" stored? (data-model gap)
- **Decision (2026-12-20):** Hard delete. Allowed only while the author is the sole voter; one transaction deletes the post and cascades the author's vote, subscription and status history, and deletes the post's `moderation_checks` rows (polymorphic target, no FK). The URL then returns 404. No `posts.deleted_at`; data model unchanged. **Addendum (2026-12-20, M1.2 design):** delete also requires that nobody else commented (official replies included), so a cascade never destroys other users' comments (POST-EC-19).
- Sources: m1-scope §2.3 "Author deletes own post → allowed only while they are the only voter [default]"; data-model `posts` has no `deleted_at` (only comments do); key decision 4 "content uses moderation_state = hidden or deleted_at".
- Proposed: hard delete (cascade the author's vote, subscriptions, status history) — no other user data is attached since they're the only voter. Alternative: add `posts.deleted_at` (data-model change, ask first).

### ✅ OQ-31 Board default sort, default status filter, tie-break, pagination
- **Decision (2026-12-20):** Default sort Top; default status filter "All except Closed" (Shipped visible); tie-break `created_at` desc, then `id` desc; cursor pagination, 20 per page, "Load more". The inbox reuses the same pagination.
- Sources: m1-scope §2.3 "Top (votes) / New [default]"; no default view, page size or pagination style.
- Proposed: default Top; default filter = all except Closed (Shipped visible); tie-break `created_at` desc then id; cursor pagination, 20 per page. Same pagination for the inbox.

### ✅ OQ-32 Is the post body required? Minimum lengths?
- **Decision (2026-12-20):** Body optional (max 5,000 chars); title 3–120 chars after trim.
- Proposed: body optional; title min 3 chars after trim.

### ✅ OQ-33 Are public status-change notes shown on the post page?
- **Decision (2026-12-20):** Yes, as a small status timeline on the post page, built in M1.3 with INBOX (no status changes exist in M1.2). Deferred in POST-AC-06.
- Sources: m1-scope §2.8 "change status (with optional public note)"; data-model `post_status_changes.note (public)`.
- Proposed: yes, as a small status timeline on the post page.

### ✅ OQ-34 Rate limit values for posting and commenting
- **Decision (2026-12-20):** Posts 5 per hour per user; comments 20 per 10 minutes per user. Fail open when Redis is down (same handling as OQ-14; moderation still runs). The draft / comment text is kept when the limit is hit.
- Sources: m1-scope §3 "Rate limits: auth, posting, voting, commenting" (only voting has an example).
- Proposed: posts 5/hour/user, comments 20/10 min/user; fail open if Redis is down (OQ-14).

### ✅ OQ-35 Draft when the magic link is opened in another browser (not in docs)
- **Decision (2026-12-20):** A draft is submitted only in the browser that holds it, once that browser is signed in (POST-EC-09 as written). No server-side drafts.
- Proposed: draft is only submitted in the browser that holds it, once that browser is signed in.

## COMMENT

### ✅ OQ-36 Comment format and max length
- **Decision (2026-12-20):** Markdown with the same sanitizer as posts; max 2,000 chars (non-empty after trim).
- Proposed: Markdown (same sanitizer as posts), max 2,000 chars.

### ✅ OQ-37 Comments on Closed/Shipped posts; author commenting on own pending post
- **Decision (2026-12-20):** Comments stay open on Closed and Shipped posts for everyone (Gleb chose this over a Closed/Shipped lock, which would add a role × status rule to create/edit/delete). On a held (pending or hidden) post nobody comments, members included; the author sees "Comments open once the post is approved." Merged posts stay locked (COMMENT-EC-03). Differs from the planning recommendation on held posts (members only).
- Sources: m1-scope §2.5 disables comments only on merged posts.
- Proposed: allowed on Closed/Shipped; on a pending post only members (not the author) can comment.

### ✅ OQ-38 Official replies: how many pinned, moderated, who edits?
- **Decision (2026-12-20):** Several official replies allowed, all pinned above other comments, oldest first. They skip the classifier: one `rules` check row is logged with decision `publish`. Any workspace member can edit or delete an official reply; edits send no email.
- Sources: m1-scope §1, §2.5 "official admin reply is pinned on top" (singular).
- Proposed: several allowed, all pinned in order, newest official last; official replies skip the classifier (members are trusted) but are logged; any member can edit/delete official replies; edits send no new email.

### ✅ OQ-39 Comment double-submit protection (data-model gap)
- **Decision (2026-12-20):** Add `comments.idempotency_key` (text, nullable) + unique `(author_id, idempotency_key)`, the same pattern and code path as posts. Data-model change approved.
- Sources: posts have `idempotency_key`; comments don't.
- Proposed: client-side disable + client-generated id used as the comment's UUID v7 (insert `ON CONFLICT DO NOTHING`) — no new column.

### ✅ OQ-40 What does `comment_count` count?
- **Decision (2026-12-20):** `comment_count` = published, non-deleted comments; updated in the same transaction on publish (incl. a clean re-check), hide, unhide (M1.3) and delete.
- Proposed: published, non-deleted comments only; updated on publish/hide/delete transitions.

## MOD

### ✅ OQ-41 Moderation API call inside the request vs. "LLM calls only in Inngest jobs" (contradiction)
- **Decision (2026-12-20):** In the request with a 2 s timeout, so clean content publishes instantly; timeout or error → `pending` + an Inngest re-check job. Recorded as an exception in CLAUDE.md and ADR-0013 (a moderation classifier is not a generative LLM call).
- Sources: CLAUDE.md "Side effects (email, LLM calls) run in Inngest jobs"; m1-scope §2.7 "Moderation API timeout mid-request → post stored as pending, job retries" (implies an in-request call); prd §5.
- Proposed: in-request call to the moderation endpoint with a short timeout (e.g. 2 s) so clean posts publish instantly; on timeout/error → pending + job. Record as an explicit exception in CLAUDE.md (the moderation endpoint is not a generative LLM call). Alternative: always pending first, job publishes within seconds (worse UX).
- Blocks: MOD, POST, COMMENT.

### ✅ OQ-42 Mode "approve every post": comments and display names too?
- **Decision (2026-12-20):** Posts only. In `approve_all` mode comments and display names follow the `auto` rules. (The mode itself is hidden until M1.3, OQ-83.)
- Sources: prd §5 "approve every post"; data-model `approve_all`.
- Proposed: posts only; comments and display names follow `auto` rules.

### ✅ OQ-43 What runs in mode "off"?
- **Decision (2026-12-20):** Mode `off`: no classifier, no blocklist, no link rule; length validation and rate limits still apply; nothing is logged to `moderation_checks`; content is published immediately.
- Proposed: no classifier, no blocklist, no link rule; validation (length) and rate limits still apply; nothing logged to `moderation_checks`.

### ✅ OQ-44 Definitions: "new account", "link", blocklist matching
- **Decision (2026-12-20):** New account = `user.created_at` less than 24 h ago; link = any URL or bare-domain pattern in the title or body; blocklist = case-insensitive whole-word match.
- Sources: prd §5 "new-account-with-links → review", "per-org blocklist".
- Proposed: new = `user.created_at` < 24 h; link = any URL or bare domain pattern in title/body; blocklist = case-insensitive whole-word match.

### ✅ OQ-45 Retry policy and auto-publish after successful re-check
- **Decision (2026-12-20):** The re-check job retries 5 times with exponential backoff up to about 1 h; a clean result publishes automatically in `auto` mode; results for a stale version are ignored; after 5 failures the content stays `pending` for a human (approval ships in M1.3).
- Sources: m1-scope §2.7 "after N failures it stays pending"; ADR-0007.
- Proposed: 5 attempts, exponential backoff up to ~1 h; a clean re-check publishes automatically in `auto` mode; results for stale versions are ignored.

### ✅ OQ-46 Display-name moderation
- **Decision (2026-12-20):** Per org (OQ-85). A name is checked when it is set or changed (one classifier call, then each org's rules for every profile the user has) and when a profile is created in a new org. While held in an org it shows as "Anonymous user" there; posts and comments are moderated separately. Name editing outside the first-post/comment field is not in M1.2.
- Sources: prd §5 "display names"; data-model `moderation_target = profile`. No display-name editing feature in M1 docs; names come from OAuth/`user.name`.
- Question: when are names checked (sign-up? first action in an org?), are they per org or global, and what is shown while a name is held?
- Proposed: check `user.name` on first action in each org and on change; while held, show "Anonymous user" in that org. Name editing UI: not in M1 unless decided.

### ✅ OQ-47 Unhide and audit of human moderation decisions
- **Decision (2026-12-20):** Unhide is allowed (hidden → published). Human approve / hide / unhide are logged in `moderation_checks` with provider `human` and a new nullable `actor_id` (FK user, ON DELETE SET NULL); `moderation_decision` gains `hide` (approve and unhide = `publish`, hide = `hide`). Data-model change approved. Per OQ-83 the human actions themselves are built in M1.3; the schema can land with the M1.2 migration.
- Sources: `moderation_checks.provider` is 'rules' | 'openai' only; no record of who approved/hid.
- Proposed: allow unhide (→ published); log human decisions as `moderation_checks` rows with provider `human` and decision publish/hold (needs enum/text change — data-model change, ask first).

### ✅ OQ-48 Notify authors about held/approved content?
- **Decision (2026-12-20):** No author emails about held or approved content in M1; the "Awaiting approval" banner on their own post is enough.
- Proposed: no email in M1; the "under review" label is enough.

## COMPANY

### OQ-49 MRR-weighted score formula
- Sources: prd §4 "MRR-weighted ranking computed at query time"; data-model votes → profiles → companies. If three users of one company vote, is that company's MRR counted three times?
- Proposed: sum of `mrr_cents` over **distinct companies** that have at least one vote on the post.
- Blocks: COMPANY-AC-07, INBOX sort, ASK.

### OQ-50 Free-mail domain list source
- Proposed: bundled static list (top ~100 providers) in code, extendable.

### OQ-51 Subdomain matching; domain removed from a company
- Proposed: exact domain match only (no subdomains); removing a domain unlinks profiles linked by `domain` via that domain (manual links stay).

### OQ-52 Manual "no company" must stick
- Proposed: `company_id = NULL` + `company_link_source = manual` means "explicitly no company" and blocks auto-linking.

### OQ-53 Where do admins see end users and override their company? Can Members see companies?
- Sources: m1-scope §2.6 "admin can override per user"; no end-user list page in M1 scope.
- Proposed: override from the voter list in the inbox post detail and from the company page; no separate "People" page in M1. Members get read access to company names/MRR (needed for MRR sort).

### OQ-54 MRR input and display
- Proposed: admins enter dollars with up to 2 decimals, stored as integer cents; displayed as `$1,234/mo`; plan is free text.

## INBOX

### OQ-55 Company filter semantics
- Question: posts **authored** by users of the company, or posts **voted** by them?
- Proposed: voted (includes authored, since the author auto-votes).

### OQ-56 Status transition rules; status change on pending/hidden posts
- Proposed: any status → any status (except `merged`); allowed on pending/hidden posts but no notifications while not published, and when the post is published later no backlog email is sent.

### OQ-57 Unban; ban effect on pending content; banning members
- Proposed: Admin/Owner can unban; banning does not hide existing content (separate hide action); workspace members and yourself cannot be banned.

### OQ-58 Tag management
- Sources: m1-scope §2.8 "add tags" only.
- Proposed: any member can create/assign; Admin/Owner can rename/recolor/delete (delete removes from posts).

## MERGE

### OQ-59 Source's tags and changelog links on merge
- Proposed: tags are unioned onto the target; changelog links stay on the source and render as the target.

### OQ-60 Merge chains and redirect code
- Proposed: when A (which has sources X) merges into B, repoint X.merged_into_id to B so every redirect is one hop; HTTP 308 permanent redirect.

### OQ-61 Merge pending/hidden source or Closed/Shipped target
- Proposed: both allowed; target keeps its status; voting stays disabled on a Closed/Shipped target.

### OQ-62 Notify subscribers on merge?
- Proposed: no email in M1.

## ROADMAP

### OQ-63 Roadmap ordering, voting from roadmap, 90-day expiry
- Proposed: order by `vote_count` desc in Planned/In progress, by `status_changed_at` desc in Shipped; vote button on cards (same VOTE rules); cache lifetime ≤ 1 day so items age out of Shipped.

## CHANGELOG

### OQ-64 Who can write and publish changelog entries?
- Sources: m1-scope §2.10 "Admin writes an entry"; prd §1 Member = triage only.
- Proposed: Admin/Owner only (publishing emails customers).

### OQ-65 "Mark as Shipped" on publish + status-change email = two emails? (gap)
- Sources: m1-scope §2.10 (publish emails voters; marks posts Shipped) and §1 (status change → email).
- Proposed: status changes made by changelog publish do not send status-change emails (set `last_notified_status = shipped`); the changelog email covers it.

### OQ-66 Linkable posts and changelog audience vs. post-level unsubscribe
- Sources: m1-scope §1, §2.10 audience = "voters of linked posts" (not subscribers).
- Proposed: only published, non-merged posts are linkable; audience = voters of linked posts who are still subscribed to that post and have org preference "all".

### OQ-67 Republish and delete entries
- Proposed: republish keeps the original `published_at`; drafts can be deleted; published entries must be unpublished before deleting.

### OQ-68 "Shipped in" link on post pages
- Proposed: yes, post page shows links to published entries that include it.

## NOTIFY

### OQ-69 What does the unsubscribe link unsubscribe from? (contradiction)
- Sources: kickoff "unsubscribe link removes [the post subscription]"; data-model "Unsubscribe links use signed tokens (HMAC of user + org)" (no post in the token) and `end_user_profiles.email_notifications`; m1-scope §2.11 "one-click unsubscribe".
- Proposed: token = HMAC(user, org, post); link removes the post subscription; footer has a second link "stop all emails from <org>" (sets preference none). `List-Unsubscribe` targets the post-level one.

### OQ-70 Exclude the acting user from notifications?
- Proposed: yes — the member who changed the status / wrote the reply / published never gets that email.

### OQ-71 Where do users manage per-org email preference?
- Proposed: a small "Email settings" page per org (`/{orgSlug}/settings`) reachable from the user menu and email footer.

### OQ-72 Event-key format
- Sources: data-model `unique (user_id, event_key)`, example `changelog:{entryId}`.
- Proposed: `status:{postId}:{post_status_changes.id}` (the row that triggered the final send), `reply:{commentId}`, `changelog:{entryId}`.

## DEMO

### OQ-73 Demo admin role and blocked actions
- **Partly decided (2026-12-04):** a demo session can't create orgs (ORG-AC-12, DEMO-AC-07). The rest of this question is still open.
- Sources: m1-scope §1 "demo admin login"; blocked: real emails, invites, "billing-like settings", org deletion. No billing exists in M1.
- Proposed: demo user is Admin (not Owner) so ownership/deletion paths are naturally blocked; additionally blocked: moderation mode/blocklist changes, member role changes, account deletion, creating new orgs, changing the demo user's profile.

### OQ-74 Real users acting on the demo board
- Proposed: allowed (it's public); the nightly reset deletes all demo-org content and end-user profiles not in the seed; their global accounts are untouched; no emails sent.

### OQ-75 Demo abuse and indexing
- Question: anyone can publish content (changelog, official replies) under the demo org's name, publicly.
- Proposed: all demo-org pages `noindex`; demo admin content goes through moderation like end-user content; reset nightly (as planned).

### OQ-76 Reset vs active sessions; demo slug
- Proposed: reset keeps the demo user and sessions (only content is reset); demo org slug `acme` (since `demo` is reserved); "Try the demo" lives at `/demo` (reserved route).

## DELETE

### OQ-77 Org state between deletion request and job completion (data-model gap)
- Proposed: add `organization.deleted_at` / `deletion_requested_at` so the org is 404 immediately and its slug stays taken until the job finishes. Data-model change — ask first.

### OQ-78 Re-authentication before deletion; immediate sign-out
- Proposed: require a session younger than 10 minutes (else re-auth via magic link/OAuth); revoke all sessions when the request is accepted.

### OQ-79 FK rules for user references not listed in ADR-0008
- Sources: data-model sets SET NULL for posts, comments, votes, changelog author, status changes, email deliveries; `invitation.inviter_id` is Better Auth's.
- Proposed: SET NULL everywhere (or delete pending invitations sent by the user); check Better Auth's default.

## Global

### ✅ OQ-80 data-model.md is still marked "draft, awaiting review"
- **Decision (2026-12-04):** data-model.md approved as written and authoritative for specs. The data-model changes proposed in OQ-30, OQ-39, OQ-47 and OQ-77 are not part of the approval; each stays open and is decided before its slice.
- Sources: data-model.md header "Status: draft 2026-12-03, awaiting Gleb's review"; prd says companion docs win.
- Question: are the specs allowed to treat it as authoritative? Several OQs above (OQ-30, OQ-39, OQ-47, OQ-77) propose data-model changes.
- Proposed: confirm the data model (with any accepted changes) before M1.2 schema work.

### ✅ OQ-81 Reserved slugs for Next.js metadata routes
- **Decision (2026-12-20):** Reserve `icon`, `apple-icon`, `opengraph-image` and `twitter-image` (added to the ORG-EC-01 list); the ORG-AC-11 test also lists root-level metadata files of those conventions (extension and numeric suffix stripped). Checked at runtime (Next 16): static `src/app/icon.svg` / `apple-icon.png` are served with their extension (`/icon.svg?…`), so they don't clash; generated `icon.tsx` etc. would be served at `/icon`. The reservation covers those, and the test also flags static files so swapping one for a generated file can't slip through. DESIGN.md §9 stays as written.
- Sources: ORG-EC-01 / ORG-AC-11 (the reserved list covers top-level route *folders*); Next.js metadata file conventions serve some routes from *files* at the root of `src/app`.
- Question: should extensionless metadata routes be reserved as org slugs?
- Facts: slugs match `^[a-z0-9]+(-[a-z0-9]+)*$`, so routes with a dot (`favicon.ico`, `robots.txt`, `sitemap.xml`, `manifest.webmanifest`) can never clash. The risk is a generated `icon.tsx`, `apple-icon.tsx`, `opengraph-image.tsx` or `twitter-image.tsx` at the app root: Next.js serves those at `/icon`, `/apple-icon`, `/opengraph-image`, `/twitter-image`, and an org with that slug would lose its board.
- Proposed: add `icon apple-icon opengraph-image twitter-image` to the ORG-EC-01 list, and extend the ORG-AC-11 test to also list root-level metadata files (extension stripped). Land it before real orgs can take these slugs.
- Blocks: decide before M1.2 (public boards get real traffic).

### OQ-82 Encrypt stored OAuth tokens
- Sources: Better Auth stores GitHub/Google access, refresh and id tokens in the `account` table in plaintext by default; it can encrypt them (`account.encryptOAuthTokens`).
- Question: encrypt them, and with which key?
- Facts: M1 never calls the providers' APIs with these tokens; they are only a liability if the database leaks. Encryption uses a server secret (default `BETTER_AUTH_SECRET`), so rotating that secret makes stored tokens unreadable (users re-link on next sign-in).
- Proposed: turn encryption on with the default secret before any feature calls provider APIs (GitHub import/drafts, M2+), or earlier when hardening for a public launch. Existing plaintext rows are replaced on the next sign-in.
- Blocks: GHDRAFT / IMPORT (M2+).


## M1.2 additions (2026-12-20)

### ✅ OQ-83 Where do moderators approve / hide in M1.2? (gap)
- **Decision (2026-12-20):** No moderation UI in M1.2. Approve / hide / unhide (MOD-AC-07, backend and UI, incl. the OQ-47 audit rows) move to M1.3 with INBOX. In M1.2 content is only held (`pending`) and auto-published by a clean re-check (`auto` mode). Mode `approve_all` stays in the DB enum but is hidden from the settings UI and rejected by the settings action until M1.3 (the Moderation card shows Automatic / Off only). Differs from the planning recommendation.
- Sources: MOD-AC-07 (approve/hide), MOD scope "moderation queue list UI (INBOX)"; INBOX ships in M1.3. In mode `approve_all` every post would be stuck until M1.3.
- Proposed: workspace members get an "Awaiting approval" option in the public board's status filter (members only) listing pending/hidden posts; the post page shows Approve / Hide / Unhide for Admin/Owner on the post and on each comment; the full queue stays in INBOX (M1.3). Alternative: no moderation UI in M1.2 and `approve_all` disabled until M1.3.
- Blocks: MOD, POST, COMMENT UI.

### ✅ OQ-84 Display name for magic-link users (gap)
- **Decision (2026-12-20):** Required once, inline: the first post or comment form shows a required "Your name on the board" field (prefilled from the OAuth name when present), saved to `user.name` (global, every org). Never show the email or its local part. Voting needs no name. **Clarified (2026-12-20, M1.2 design):** the field appears only while `user.name` is empty; OAuth users keep their provider name without a prompt (it is still moderated per org).
- Sources: Better Auth creates magic-link users with `user.name = ""`; OAuth users get the provider name. Posts and comments show the author's display name.
- Proposed: required once, inline in the first post/comment form (prefilled from the OAuth name when present), saved to `user.name` (global); never show the email or its local part. Alternatives: optional with an "Anonymous user" fallback; never ask.
- Blocks: POST, COMMENT, MOD-EC-07.

### ✅ OQ-85 Display-name moderation: where is the held state stored, and who approves it? (data-model gap, found 2026-12-20)
- **Decision (2026-12-20):** Per org. New column `end_user_profiles.name_moderation_state` (moderation_state, default `published`). The name text stays global in `user.name`; each org's rules (incl. its blocklist) plus one shared classifier result decide the state per org; a held name shows as "Anonymous user" in that org only. Checks are logged per org with target `profile`. Human approval of names comes with INBOX (M1.3). Data-model change approved. **Addendum (2026-12-20, M1.2 design):** a profile created lazily in an org (first vote, post or comment) for a user with a non-empty name starts `pending` and the request only enqueues the re-check job; a name saved in a form is checked in the request for the current org. Overrides the planning recommendation for OQ-46 ("global").
- Sources: MOD covers display names (prd §5, `moderation_target = profile`), but no table has a moderation state for a name; `user.name` is global while moderators are per org (ADR-0009). `moderation_checks.organization_id` is required.
- Question: global state on `user` (one org's admin would approve a name shown in every org) or per-org state on `end_user_profiles` (each org judges the name separately)?
- Proposed: see the decision below. Ties to OQ-46.
- Blocks: MOD-EC-07, data model.

### ✅ OQ-86 Official reply email in M1.2 (found 2026-12-20)
- **Decision (2026-12-20):** No official-reply email in M1.2; NOTIFY adds it in M1.4 with no backfill for earlier replies. Until then the members' checkbox reads "Post as official reply (pinned)"; M1.4 changes it to "… pinned, emails subscribers".
- Sources: COMMENT-AC-03 triggers NOTIFY-AC-02; NOTIFY is M1.4. The UI spec's checkbox says "pinned, emails subscribers".
- Question: what does an official reply do about email in M1.2, and what does the checkbox say?
- Blocks: COMMENT-AC-03, UI spec.

### ✅ UI-01 Expanded composer layout (design)
- **Decision (2026-12-20):** The screen version (composer-states.png): visible "Title" and "Details" labels, a counter and error per field. Motion unchanged (DESIGN.md §6).
- Sources: `docs/design/m1.2/composer-states.png` shows labelled "Title" and "Details" fields with a counter each; the design-system preview keeps the title input unlabelled with one combined counter.
- Proposed: the screen version (visible labels, per-field counters and errors). Motion is the same either way.
- Blocks: composer (POST UI).

### OQ-87 Remote images in user Markdown (found 2026-12-21)
- Sources: `Markdown` (react-markdown + rehype-sanitize default schema, POST-EC-03, COMMENT-EC-12) keeps `![alt](https://…)`, so posts and comments load images from any host. A remote image can act as a tracking pixel (viewer IP, user agent, read time) and can change after moderation.
- Question: what happens to `![](…)` in posts and comments?
- Options: (a) allow as today; (b) strip images (render the alt text or a link instead); (c) proxy them through our own image proxy (no viewer IP leaks; extra cost and an SSRF surface).
- Blocks: decide before the M1 release (POST, COMMENT rendering).

### OQ-88 Merged-post redirect status (found 2026-12-21)
- **Ruling for M1.2 (2026-12-21):** keep the redirect in the post page loader (`permanentRedirect`). The page streams, so a merged URL answers 200 with a meta-refresh to the target instead of an HTTP 308. No merges exist before M1.3, so nothing user-facing depends on it yet.
- Sources: POST-EC-12, MERGE-AC-02 ("308 to the target"); `node_modules/next/dist/docs` permanentRedirect.md ("When used in a streaming context, this will insert a meta tag…") and loading.md.
- Question: where does the true HTTP 308 for merged URLs come from?
- Options: (a) a proxy (middleware) lookup of merged public ids; (b) a route handler for `/{org}/p/{id}` in front of the page; (c) a redirect table refreshed on merge.
- Blocks: M1.3 MERGE (decide before merges ship).

### OQ-89 Link-rule false positives for new accounts (found 2026-12-22)
- Sources: MOD-AC-06 and its implementation note; `src/server/moderation/rules.ts`. A bare domain counts as a link when its TLD is on the allowlist, and some allowlisted TLDs are English words (`it`, `in`, `to`, `so`, `me`, `us`). A lower-case typo with a missing space ("done.it", "tried.so") from an account under 24 h old is held as `pending`. Capitalised sentence starts ("ends.Then") and file names ("Next.js/React") are not links.
- Known limitation in M1.2: a rules hold has no approve UI until M1.3 (OQ-83), so such a post or comment stays "Awaiting approval".
- Question: drop word-like TLDs from the allowlist, or rely on M1.3's approve UI?
- Blocks: M1.3 moderation (revisit together with the approve UI).
