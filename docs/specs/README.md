# Feature specs — index

Feature specs say **what** a feature does (acceptance criteria, edge cases, permissions). Design specs (`docs/superpowers/specs/`) say how; plans (`docs/superpowers/plans/`) list tasks. See kickoff §6.
Status flow: `draft` → `ready` → `in-progress` → `done`. Only `ready` specs may be implemented (CLAUDE.md). Test names start with the AC/EC ID (`it("VOTE-AC-03: …")`); items marked **Deferred** are not in M1 and need no test.
Unresolved ambiguities: [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md). Template: [_template.md](_template.md).

| ID | Feature | Milestone / slice | Status | Design spec | Plan | PRs |
|---|---|---|---|---|---|---|
| [AUTH](AUTH-auth-and-accounts.md) | Auth and accounts | M1.1 | done | [design](../superpowers/specs/2026-12-04-m1.1-skeleton-design.md) | [plan](../superpowers/plans/2026-12-04-m1.1-skeleton.md) | [#2](https://github.com/GrudievG/launchpad/pull/2), [#3](https://github.com/GrudievG/launchpad/pull/3), release [#5](https://github.com/GrudievG/launchpad/pull/5) |
| [ORG](ORG-organizations.md) | Organizations, slugs, default board, roles | M1.1 | done | [design](../superpowers/specs/2026-12-04-m1.1-skeleton-design.md) | [plan](../superpowers/plans/2026-12-04-m1.1-skeleton.md) | [#2](https://github.com/GrudievG/launchpad/pull/2), [#3](https://github.com/GrudievG/launchpad/pull/3), release [#5](https://github.com/GrudievG/launchpad/pull/5) |
| [MEMBER](MEMBER-members-and-invites.md) | Members, invites, role changes | M1.3 (role checks M1.1) | ready | — | — | — |
| [POST](POST-posts.md) | Posts and board | M1.2 | done | [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) | [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) | [#13](https://github.com/GrudievG/launchpad/pull/13), release [#16](https://github.com/GrudievG/launchpad/pull/16) |
| [VOTE](VOTE-voting.md) | Voting | M1.2 | done | [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) | [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) | [#13](https://github.com/GrudievG/launchpad/pull/13), release [#16](https://github.com/GrudievG/launchpad/pull/16) |
| [COMMENT](COMMENT-comments.md) | Comments and official reply | M1.2 | done | [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) | [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) | [#13](https://github.com/GrudievG/launchpad/pull/13), release [#16](https://github.com/GrudievG/launchpad/pull/16) |
| [MOD](MOD-moderation.md) | Pre-publish moderation | M1.2 | done | [design](../superpowers/specs/2026-12-20-m1.2-public-board-design.md) | [plan](../superpowers/plans/2026-12-20-m1.2-public-board.md) | [#13](https://github.com/GrudievG/launchpad/pull/13), release [#16](https://github.com/GrudievG/launchpad/pull/16) |
| [COMPANY](COMPANY-companies.md) | Companies and customer attributes | M1.3 | ready | — | — | — |
| [INBOX](INBOX-admin-inbox.md) | Admin inbox and triage | M1.3 | ready | — | — | — |
| [MERGE](MERGE-merge-posts.md) | Merge posts | M1.3 | ready | — | — | — |
| [ROADMAP](ROADMAP-roadmap.md) | Public roadmap | M1.3 | ready | — | — | — |
| [CHANGELOG](CHANGELOG-changelog.md) | Changelog | M1.4 | ready | — | — | — |
| [NOTIFY](NOTIFY-email-notifications.md) | Email notifications | M1.4 | ready | — | — | — |
| [DEMO](DEMO-demo-org.md) | Demo org | M1.4 | ready | — | — | — |
| [DELETE](DELETE-account-and-org-deletion.md) | Account and org deletion | M1.4 | ready | — | — | — |
| [DUP](DUP-duplicate-check.md) | Duplicate check | M2 | draft | — | — | — |
| [ASK](ASK-ask-your-data.md) | Ask your data | M2 | draft | — | — | — |
| [IMPORT](IMPORT-import-feedback.md) | Import feedback + review queue | M3 | draft | — | — | — |
| [GHDRAFT](GHDRAFT-github-changelog-drafts.md) | GitHub changelog drafts | M4 | draft | — | — | — |
| [TRIAGE](TRIAGE-triage-assistant.md) | Triage assistant (optional) | M5 | draft | — | — | — |
| [MCP](MCP-mcp-server.md) | MCP server (optional) | M5 | draft | — | — | — |
| [IDENTIFY](IDENTIFY-signed-identify.md) | Signed identify (SSO redirect) | TBD | draft | — | — | — |
