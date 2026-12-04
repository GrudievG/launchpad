# ADR-0005: Inngest for background jobs

Status: Accepted · Date: 2026-12-03

## Context
Serverless has no always-on worker (RabbitMQ/BullMQ consumers don't fit). Need: emails out of request, retries, debounce (status-change emails), idempotency, cron (demo reset), delays, waiting for human approval (M3 import review).

## Decision
Inngest. Functions live in the repo and are served by a Route Handler; Inngest calls them over HTTP. Work split into `step.run()` durable steps.

## Alternatives
Trigger.dev — better for long-running tasks, fully open-source self-host; not needed. Vercel Workflow — newest, more Vercel lock-in. Upstash QStash/Workflow — would consolidate with Redis vendor; less mature event model, check debounce support. RabbitMQ/BullMQ — need a long-running worker process (used in Matchday instead).

## Consequences
One more vendor; local dev via Inngest dev server; every side effect (email, LLM call) inside a step with an idempotency key.
