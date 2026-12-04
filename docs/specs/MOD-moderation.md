# MOD — Pre-publish moderation
Status: ready · Slice: M1.2 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: m1-scope §2.3, §2.5, §2.7, §2.8, §3 · prd §5 · data-model (moderation_checks, organization extra fields, enums) · ADR-0007

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; see [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As a team running a public board, I want harmful content held for review before anyone sees it so that our board never shows spam or abuse — even when the moderation API is down.
As an end user, I want my legitimate post to appear quickly and, if held, to know it is under review.

## Scope
In: rules layer (length, links, per-org word blocklist, new-account-with-links), OpenAI `omni-moderation-latest` classifier via the moderation adapter, decision logic per org mode (off / auto / approve every post), `moderation_checks` log, fail-closed with background re-check, admin approve / hide, moderation settings (mode, blocklist), re-moderation on edit, display-name checks.
Out: rate limits themselves (each feature) · moderation queue list UI (INBOX filter by moderation state) · AI features beyond the moderation API · appeals.

## Acceptance criteria
- MOD-AC-01 Given a create or edit of a post, comment or display name, Then the moderation pipeline runs before the content becomes visible to others, and every rule/classifier result is stored as a `moderation_checks` row (provider `rules` or `openai`, flagged, categories, scores, decision, error).
- MOD-AC-02 Given mode `auto`, When rules pass and the classifier does not flag, Then state = `published`; When any rule or the classifier flags, Then state = `pending` (author sees it labelled, OQ-19).
- MOD-AC-03 Given mode `approve_all`, When a new post is created, Then state = `pending` until a human approves it, regardless of check results (checks still run and are logged). **[comments and display names too? — OQ-42]**
- MOD-AC-04 Given mode `off`, Then content is published without the classifier. **[which rules still run — OQ-43]**
- MOD-AC-05 Given the per-org blocklist contains a word, When content matches it, Then state = `pending`. **[matching rules — OQ-44]**
- MOD-AC-06 Given content with links from a "new account", Then state = `pending`. **[definition of new account and link — OQ-44]**
- MOD-AC-07 Given an authorized moderator (OQ-20), When they approve pending content, Then it becomes `published`; When they hide published or pending content, Then it becomes `hidden` (404 and `noindex` for others; the author still sees it labelled). Content is never auto-deleted. **[unhide, audit of human decisions — OQ-47]**
- MOD-AC-08 Given an Admin/Owner, When they change the org's moderation mode or blocklist in settings, Then new checks use the new values immediately.
- MOD-AC-09 Given the classifier is called, Then it is called only through `src/server/adapters/` (moderation adapter), which can be faked in tests.
- MOD-AC-10 Given the unit test suite, Then the decision function (mode × rule results × classifier result × error) is covered by table-driven tests.

## Edge cases
- MOD-EC-01 Moderation API timeout or error mid-request → content stored as `pending` (decision `error`), a background job retries with backoff; after N failures it stays pending for a human. **[N, backoff, timeout — OQ-45; in-request call vs CLAUDE.md "LLM calls in Inngest" — OQ-41]**
- MOD-EC-02 Background re-check succeeds and nothing is flagged → content is published automatically in mode `auto`; stays pending in `approve_all`. **[proposed — OQ-45]**
- MOD-EC-03 Admin approved a post, author edits it → re-checked; if flagged → back to `pending`; if clean → stays `published`.
- MOD-EC-04 Mode switched from `approve_all` to `auto` (or `off`) → existing pending content stays pending (no silent mass publish).
- MOD-EC-05 Upstream re-check of content that was edited again meanwhile → result applies only if it is for the latest version (stale results ignored). **[proposed — OQ-45]**
- MOD-EC-06 Content hidden by a human → no automatic re-check republishes it.
- MOD-EC-07 Display name flagged → **[when checked, what is shown meanwhile — OQ-46]**
- MOD-EC-08 Author is notified about approve/hold? → **[not in docs — OQ-48]**
- MOD-EC-09 Pending/hidden content never appears on board, roadmap, changelog links, RSS, sitemap or emails.
- MOD-EC-10 Classifier input is untrusted user text; title and body checked together; no user text is ever interpreted as instructions.
- MOD-EC-11 Moderation check for another org's content (forged target id) → impossible via helpers; `moderation_checks.organization_id` always the content's org.
- MOD-EC-12 OpenAI terms of use for the moderation endpoint must be verified before launch (prd §5) — tracked as a release checklist item, not a test.

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| See own pending/hidden content | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| See all pending/hidden content | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Approve / hide | ✗ | ✗ | ✗ | OQ-20 | ✓ | ✓ |
| Change moderation mode / blocklist | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |

## Data
- Write: `moderation_checks`; `posts.moderation_state`, `comments.moderation_state`; `organization.moderation_mode`, `organization.word_blocklist`.
- Read: `user.created_at` (new-account rule), org settings.
- Migrations: `moderation_checks` table, enums `moderation_mode`, `moderation_target`, `moderation_decision`, `moderation_state` — M1.2.

## UI states
Author: "under review" label on own pending/hidden content (wording OQ-19). Admin: approve / hide buttons on post and comment rows (INBOX), moderation-state filter, check details (flags/categories) on the item. Settings: mode radio (off / auto / approve every post) with explanation, blocklist editor. Design pending.

## Notifications / jobs / rate limits
- Job: moderation re-check (Inngest, `step.run`, idempotency key per target + version, retries with backoff).
- No emails in M1 (OQ-48).
- Rate limits live in POST/COMMENT; the "rules layer" reuses them.

## Open questions
OQ-19, OQ-20, OQ-41 … OQ-48.
