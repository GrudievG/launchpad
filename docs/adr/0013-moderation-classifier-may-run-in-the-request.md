# ADR-0013: The moderation classifier may run in the request

Status: Accepted · Date: 2026-12-20

## Context
CLAUDE.md says side effects, including LLM calls, run in Inngest jobs. Pre-publish moderation (ADR-0007, MOD) calls OpenAI `omni-moderation-latest` on every post, comment and display name. If that call always ran in a job, every new post would start as "Awaiting approval" and flip to published a few seconds later, so the author would see a held state on clean content and the post page would need polling. m1-scope §2.7 already assumes an in-request call ("Moderation API timeout mid-request → pending, job retries"). See OQ-41 in docs/specs/OPEN-QUESTIONS.md.

## Decision
The moderation classifier may be called inside the request, through the moderation adapter (`src/server/adapters/`), with a 2 s timeout. A clean result publishes the content immediately. On timeout or error the content is stored as `pending` (decision `error`) and an Inngest re-check job runs inside `step.run()` with an idempotency key per target and version (5 retries, backoff up to about 1 h — OQ-45). The exception covers only the moderation classifier: it is a classification endpoint, not a generative LLM call. Generative LLM calls (M2+) and all email except ADR-0011 stay in Inngest jobs.

## Alternatives
Always store as `pending` and let a job publish within seconds: no exception to the rule, but every author sees a held state on clean content and the UI needs polling or a refresh. Call without a timeout: a slow API would hang the request.

## Consequences
Creating or editing content can take up to about 2 s longer when the API is slow. Fail-closed is preserved (ADR-0007): an outage holds content, it never publishes unchecked. The adapter must be fakeable in tests (MOD-AC-09). New exceptions need their own ADR.
