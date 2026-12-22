# MOD — Pre-publish moderation
Status: done · Slice: M1.2 (human approve/hide/unhide and mode `approve_all`: M1.3) · Owner: Gleb
Links: design spec [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) · plan [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) · PR(s) [#13](https://github.com/GrudievG/launchpad/pull/13) · UI: [m1.2-public-board-ui](../design/m1.2-public-board-ui.md) · related ADRs: [ADR-0007](../adr/0007-pre-publish-moderation-hold-don-t-reject.md), [ADR-0005](../adr/0005-inngest-for-background-jobs.md), [ADR-0013](../adr/0013-moderation-classifier-may-run-in-the-request.md)
Sources: m1-scope §2.3, §2.5, §2.7, §2.8, §3 · prd §5 · data-model (moderation_checks, organization extra fields, end_user_profiles, enums) · ADR-0007

Items tagged **[decided — OQ-xx]** were settled in [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md) (2026-12-20). Items marked **Deferred (M1.x)** are not built in M1.2 and need no M1.2 test.

## Problem / user story
As a team running a public board, I want harmful content held for review before anyone sees it so that our board never shows spam or abuse — even when the moderation API is down.
As an end user, I want my legitimate post to appear quickly and, if held, to know it is awaiting approval.

## Scope
In (M1.2): rules layer (length, links, per-org word blocklist, new-account-with-links), OpenAI `omni-moderation-latest` classifier via the moderation adapter (in the request, 2 s timeout), decision logic for modes `auto` and `off`, `moderation_checks` log, fail-closed with background re-check, moderation settings (mode Automatic / Off, blocklist), re-moderation on edit, per-org display-name checks.
In (M1.3, with INBOX): human approve / hide / unhide with audit rows, mode `approve_all`, approving held display names. **[decided — OQ-83]**
Out: rate limits themselves (each feature) · moderation queue list UI (INBOX) · AI features beyond the moderation API · appeals · author emails about held/approved content (OQ-48).

## Acceptance criteria
- MOD-AC-01 Given a create or edit of a post, comment or display name, Then the moderation pipeline runs before the content becomes visible to others, and every rule/classifier result is stored as a `moderation_checks` row (provider `rules` or `openai`, flagged, categories, scores, decision, error). Exceptions: mode `off` logs nothing (AC-04); official replies log one `rules` row with decision `publish` (COMMENT-AC-03).
- MOD-AC-02 Given mode `auto`, When rules pass and the classifier does not flag, Then state = `published`; When any rule or the classifier flags, Then state = `pending` (author sees it labelled "Awaiting approval", OQ-19).
- MOD-AC-03 **Deferred (M1.3):** Given mode `approve_all`, When a new post is created, Then state = `pending` until a human approves it, regardless of check results (checks still run and are logged). Comments and display names follow the `auto` rules in this mode. **[decided — OQ-42, OQ-83]**
- MOD-AC-04 Given mode `off`, Then content is published immediately without the classifier, the blocklist or the link rule; length validation and rate limits still apply; nothing is logged to `moderation_checks`. **[decided — OQ-43]**
- MOD-AC-05 Given the per-org blocklist contains a word, When content contains it as a whole word (case-insensitive), Then state = `pending`. **[decided — OQ-44]**
- MOD-AC-06 Given content with a link (any URL or bare-domain pattern in title or body) from a new account (`user.created_at` less than 24 h ago), Then state = `pending`. **[decided — OQ-44]**
  - Implementation detail (M1.2 review): a "link" is a `scheme://` URL, a `www.` host, a bare domain followed by a `/path` (unless its "TLD" is a common file extension such as js, ts, md, json — so "Next.js/React" is prose), or a bare domain whose TLD is on a short allowlist (com, net, org, io, dev, app, co, ai, me, xyz, info, biz, ru, de, uk, fr, es, it, nl, pl, ua, ca, au, in, br, jp, cn, us, eu, ly, gg, tv, sh, so, to; all lower or all upper case). Dotted prose such as "Next.js", "README.md" or "ends.Then" is not a link: a rules hold has no approve UI until M1.3, so false positives would stay held. Remaining false positives: OQ-89.
- MOD-AC-07 **Deferred (M1.3):** Given an Admin/Owner (OQ-20), When they approve pending content, Then it becomes `published`; When they hide published or pending content, Then it becomes `hidden` (404 and `noindex` for others; the author still sees it labelled "Hidden"); When they unhide hidden content, Then it becomes `published`. Each action is logged as a `moderation_checks` row with provider `human`, `actor_id` = the moderator and decision `publish` (approve, unhide) or `hide`. Content is never auto-deleted. **[decided — OQ-47, OQ-83]**
- MOD-AC-08 Given an Admin/Owner, When they change the org's moderation mode (Automatic / Off in M1.2) or blocklist in settings, Then new checks use the new values immediately.
- MOD-AC-09 Given the classifier is called, Then it is called only through `src/server/adapters/` (moderation adapter), which can be faked in tests.
- MOD-AC-10 Given the unit test suite, Then the decision function (mode × rule results × classifier result × error) is covered by table-driven tests.
- MOD-AC-11 Given M1.2, When the settings action receives mode `approve_all`, Then it is rejected; the settings UI offers Automatic and Off only. (M1.3 lifts this.) **[decided — OQ-83]**
- MOD-AC-12 Given a display name is set or changed, or a user's profile is created in a new org, Then the name is checked per org: one classifier result shared across orgs plus each org's rules (incl. its blocklist) set `end_user_profiles.name_moderation_state` for that org, logged as `moderation_checks` with target `profile` and that org's `organization_id`. A profile created lazily in a new org for a user with a non-empty name starts `pending` and only enqueues the re-check job (no classifier call in that request); a name saved in a form is checked in the request for the current org. While held (`pending` or `hidden`) in an org, the name shows as "Anonymous user" there; the post or comment itself is moderated separately. **[decided — OQ-46, OQ-85]**
- MOD-AC-13 Given a create or edit in mode `auto`, Then the classifier is called inside the request with a 2 s timeout, so clean content publishes immediately; on timeout or error the content is stored as `pending` (decision `error`) and a re-check job is sent (EC-01). **[decided — OQ-41, ADR-0013]**

## Edge cases
- MOD-EC-01 Moderation API timeout (2 s) or error mid-request → content stored as `pending` (decision `error`); an Inngest re-check job retries 5 times with exponential backoff up to about 1 h; after 5 failures it stays pending for a human (approval ships in M1.3). **[decided — OQ-41, OQ-45]**
- MOD-EC-02 Background re-check succeeds and nothing is flagged → content is published automatically in mode `auto` (and `comment_count` updated, COMMENT-AC-02); stays pending in `approve_all` (M1.3). **[decided — OQ-45]**
- MOD-EC-03 Content that was published (by checks, or approved in M1.3) is edited by its author → re-checked; if flagged → back to `pending`; if clean → stays `published`.
- MOD-EC-04 Mode switched (e.g. `auto` → `off`, or from `approve_all` in M1.3) → existing pending content stays pending (no silent mass publish).
- MOD-EC-05 Upstream re-check of content that was edited again meanwhile → result applies only if it is for the latest version (stale results ignored); every check row records `content_version`. **[decided — OQ-45; column approved 2026-12-20]**
- MOD-EC-06 Content hidden by a human (M1.3) → no automatic re-check republishes it.
- MOD-EC-07 Display name flagged in an org → `name_moderation_state = pending` there; shown as "Anonymous user" in that org only; other orgs decide separately. **[decided — OQ-46, OQ-85]**
- MOD-EC-08 Authors get no email when content is held or approved; the "Awaiting approval" banner on their own content is enough. **[decided — OQ-48]**
- MOD-EC-09 Pending/hidden content never appears on board, roadmap, changelog links, RSS, sitemap or emails.
- MOD-EC-10 Classifier input is untrusted user text; title and body checked together; no user text is ever interpreted as instructions.
- MOD-EC-11 Moderation check for another org's content (forged target id) → impossible via helpers; `moderation_checks.organization_id` always the content's org.
- MOD-EC-12 OpenAI terms of use for the moderation endpoint must be verified before launch (prd §5) — tracked as a release checklist item, not a test. **Checked 2026-12-22 (Gleb):** the [moderation guide](https://developers.openai.com/api/docs/guides/moderation) says the endpoint is free and sets no limit on moderating third-party user content; the only restriction is never submitting known CSAM.
- MOD-EC-13 Author deletes their own post (POST-AC-09) → its `moderation_checks` rows are deleted in the same transaction. **[decided — OQ-30]**

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| See own pending/hidden content | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| See all pending/hidden content (by URL in M1.2) | ✗ | ✗ | ✗ | ✓ | ✓ | ✓ |
| Approve / hide / unhide (M1.3) | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| Change moderation mode / blocklist | ✗ | ✗ | ✗ | ✗ (read-only) | ✓ | ✓ |
**[decided — OQ-20]**

## Data
- Write: `moderation_checks` (incl. `actor_id` and provider `human` from M1.3); `posts.moderation_state`, `comments.moderation_state`, `end_user_profiles.name_moderation_state`; `organization.moderation_mode`, `organization.word_blocklist`.
- Read: `user.created_at` (new-account rule), `user.name`, org settings.
- Migrations (M1.2): `moderation_checks` table (with `actor_id`), enums `moderation_mode`, `moderation_target`, `moderation_decision` (incl. `hide`), `moderation_state`; `end_user_profiles.name_moderation_state`.

## UI states
Layout and copy: [docs/design/m1.2-public-board-ui.md](../design/m1.2-public-board-ui.md).
M1.2 — Author: "Awaiting approval" banner on own held content (OQ-19). Member viewing a held post by URL: the same panel, no buttons. Settings: Moderation card with Automatic / Off radio cards, explanation, blocklist chip input; Members see it read-only. M1.2 wording: the switching-modes note says held content stays held until an Admin reviews it (the "Awaiting approval" filter ships in M1.3; restore the mockup text then).
M1.3 — Admin approve / hide / unhide on posts and comments, "Why it was held" check table, members' "Awaiting approval" board filter / INBOX queue, third mode card "Approve every post".

## Notifications / jobs / rate limits
- Job: moderation re-check (Inngest, `step.run`, idempotency key per target + version, 5 retries with backoff up to ~1 h).
- No emails in M1 (OQ-48).
- Rate limits live in POST/COMMENT; the "rules layer" reuses them.

## Open questions
None open. Decided: OQ-19, OQ-20, OQ-41 … OQ-48, OQ-83, OQ-85.
