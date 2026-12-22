# Handoffs

One handoff per slice (M1.1, M1.2, …), written after the slice is released to production and the smoke check passed, in the same PR that marks its specs `done` (or right after).
File name: `YYYY-MM-DD-<slice>-<short-name>.md`, e.g. `2026-12-12-m1.1-skeleton.md`.

## Template

```markdown
## Handoff — <slice> — <date>
Shipped: <what is live, URL>
Specs: <IDs done / changed, links>
Deviations from docs: <what changed vs PRD/ADRs/data model and why>
New decisions / ADRs: <list>
Problems solved (for README): <2–3 bullets>
Open questions needing a product decision: <list>
What slowed me down / process changes: <list>
Next: <next slice or design session>
```

## Index

- [M1.1 Skeleton — 2026-12-12](2026-12-12-m1.1-skeleton.md)
- [M1.2 Public board — 2026-12-22](2026-12-22-m1.2-public-board.md)
