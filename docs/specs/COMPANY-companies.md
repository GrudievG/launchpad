# COMPANY — Companies and customer attributes
Status: ready · Slice: M1.3 · Owner: Gleb
Links: design spec — · plan — · PR(s) — · related ADRs: [ADR-0008](../adr/0008-account-deletion-anonymizes-instead-of-erasing.md), [ADR-0005](../adr/0005-inngest-for-background-jobs.md)
Sources: m1-scope §1, §2.1, §2.4, §2.6, §2.8 · prd §1, §4, §6 · data-model (companies, company_domains, end_user_profiles, votes MRR weighting)

Items tagged **[proposed — OQ-xx]** are not stated in the product docs; **[default]** = m1-scope default. See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

## Problem / user story
As an Admin, I want to record which companies our end users belong to, with their plan and MRR, so that I can see what our biggest paying customers want, not just what is most voted.

## Scope
In: company CRUD (name, email domains, plan, MRR), automatic linking of end users by email domain, manual override per end user, link-source protection, background re-link job, unlink on company delete, MRR-weighted score definition (consumed by INBOX).
Out: inbox sorting UI (INBOX) · signed identify / external_id sync (IDENTIFY) · import (IMPORT) · multi-currency, billing.

## Acceptance criteria
- COMPANY-AC-01 Given an Admin/Owner, When they create a company with name, one or more email domains, plan (free text) and MRR, Then a `companies` row (`source = manual`, `mrr_cents` integer) and `company_domains` rows (lowercased) are created. MRR is in the org's single currency, USD **[default]**. **[input format — OQ-54]**
- COMPANY-AC-02 Given an existing company, When an Admin edits name, plan, MRR or domains, Then changes are saved; MRR changes affect MRR-weighted scores immediately (computed at query time).
- COMPANY-AC-03 Given an end-user profile is created (first post/vote/comment in the org), When the user's email domain matches a company domain in that org, Then `company_id` is set with `company_link_source = domain`.
- COMPANY-AC-04 Given an Admin, When they set or change an end user's company manually, Then `company_id` is updated with `company_link_source = manual`. **[where admins do this — OQ-53; manual "no company" — OQ-52]**
- COMPANY-AC-05 Given a company is created or gets a new domain, Then a background job links existing end-user profiles in that org whose email domain matches and whose link is not `manual`.
- COMPANY-AC-06 Given a company is deleted, Then its domains are deleted and linked profiles get `company_id = NULL` (ON DELETE SET NULL); users and their votes stay.
- COMPANY-AC-07 Given posts with votes, Then each post's MRR-weighted score is computed at query time by joining votes → end_user_profiles (org, user) → companies; anonymized votes and users without a company add 0. **[formula — OQ-49]**
- COMPANY-AC-08 Given an Admin, Then the companies page lists companies with name, domains, plan, MRR and number of linked end users.

## Edge cases
- COMPANY-EC-01 Free-mail domains (gmail.com, outlook.com, …) are rejected as company domains and never auto-link. **[list source — OQ-50]**
- COMPANY-EC-02 Same domain added to two companies in one org → `unique (organization_id, domain)` rejects with "domain already belongs to <company>". Same domain in two different orgs → allowed.
- COMPANY-EC-03 Company created after users exist → AC-05 job links them (idempotent; re-running changes nothing).
- COMPANY-EC-04 Company deleted → users unlinked, not deleted (AC-06).
- COMPANY-EC-05 Manual link is never overwritten by domain auto-linking (profile creation, re-link job, email change).
- COMPANY-EC-06 Domain input normalization: lowercase, trim, strip leading `@`/scheme; invalid domain rejected. **[subdomain matching — OQ-51]**
- COMPANY-EC-07 Domain removed from a company → **[unlink domain-linked users? — OQ-51]**
- COMPANY-EC-08 **Deferred (not in M1, no test).** User's email changes → re-link per AUTH-EC-05 (no email change in M1, OQ-05). The re-link function from AC-05 is reused then.
- COMPANY-EC-09 MRR negative, fractional cents or non-numeric → rejected; stored only as integer cents.
- COMPANY-EC-10 Anonymized votes (deleted accounts) → profile gone → weight 0 (ADR-0008).
- COMPANY-EC-11 Workspace members who are also end users get linked like anyone else (OQ-17).
- COMPANY-EC-12 Company/profile of another org referenced by forged id → rejected (composite FKs, tenant helpers).

## Permissions
| Action | Anonymous | End user | Banned | Member | Admin | Owner |
|---|---|---|---|---|---|---|
| View companies / MRR | ✗ | ✗ | ✗ | ✓ (needed for MRR sort) | ✓ | ✓ |
| Create / edit / delete company | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
| Manually link end user | ✗ | ✗ | ✗ | ✗ | ✓ | ✓ |
prd §1 puts companies under Admin "settings"; Member read access is **[proposed — OQ-53]**.

## Data
- Write: `companies`, `company_domains`, `end_user_profiles.company_id`, `end_user_profiles.company_link_source`.
- Read: `user.email`, `votes` (MRR score).
- Constraints: `unique (organization_id, domain)`; `unique (organization_id, external_id)` where not null; `company_id` ON DELETE SET NULL.
- Migrations: `companies`, `company_domains`, enums `link_source`, `data_source` — M1.3.

## UI states
Companies list (empty: "Add your first company"), create/edit form with domain chips and validation (free-mail, duplicate), delete confirm ("N users will be unlinked"), linked users list, manual override control (OQ-53). Design pending.

## Notifications / jobs / rate limits
- Job: re-link existing profiles on company create / domain add (Inngest, idempotent per company + domain).
- No emails, no rate limits.

## Open questions
OQ-17, OQ-49 … OQ-54.
