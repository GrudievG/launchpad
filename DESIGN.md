# DESIGN.md — Launchpad UI rules

Read this before building or changing any UI. `CLAUDE.md` covers code rules; this file covers how things look and move.
Visual reference: the Launchpad Design System and the M1.2 screens in the planning project (exported to `docs/design/`). If this file and a picture disagree, this file wins. If this file and a feature spec disagree about behaviour, the spec wins.

## 1. Sources of truth

| What | Where |
|---|---|
| Tokens (colours light and dark, radius, shadow, motion) | `src/app/globals.css`, from `docs/design/tokens.json` |
| Fonts | `src/app/layout.tsx` via `next/font/google` |
| Primitives (Button, Input, Card, Badge, VoteButton, Toast…) | `src/components/primitives/*`, the only place that imports `@/components/ui/*` (shadcn) |
| Logo and icons | `public/brand/*.svg`; favicon in `src/app/icon.svg`, `src/app/apple-icon.png` |
| Screens | `docs/design/m1.2/*.png`, `docs/design/m1.2-public-board-ui.md` |

**Never hard-code a colour, shadow, radius or duration in a component.** Use tokens through Tailwind (`bg-primary`, `text-muted-foreground`, `rounded-xl`, `shadow-md`, `duration-[var(--dur-slow)]`). A missing token means a new token in `globals.css` and `docs/design/tokens.json`, never a hex value in a component.

## 2. Principles

1. Familiar SaaS patterns first; personality comes only from the vote control, the composer motion and the logo.
2. **One accent: Evergreen** (`primary`). Use it only for the voted state, the primary action in an area, focus rings, selection and links. Never for large backgrounds.
3. Lines over boxes: list rows use `border-t` dividers. Use cards only for real containers.
4. Motion only to show a state change. No gradients, glows, glassmorphism, emoji or left-border cards.
5. Every text/background pair is at least 4.5:1 in light **and** dark. Colour is never the only signal.

## 3. Colour tokens

| Token (CSS var / Tailwind) | Light | Dark | Use |
|---|---|---|---|
| `background` | #FFFFFF | #0C110F | page |
| `subtle` | #F6F8F7 | #131917 | wells, row hover, inputs inside cards |
| `muted` | #EFF2F0 | #1A211E | segmented track, skeletons, chips |
| `foreground` | #0E1512 | #E7EDEA | text |
| `muted-foreground` | #5C6863 | #97A39E | meta, captions, placeholders |
| `border` / `input` | #E2E7E4 / #C3CBC7 | #27302C / #3E4A45 | dividers / form borders |
| `card` | #FFFFFF | #131917 | cards, popovers |
| `primary` · `primary-hover` · `primary-foreground` | #1E6B4F · #17573F · #FFFFFF | #4CC08E · #6FD3A8 · #0C110F | brand, voted, primary buttons |
| `ring` | #1E6B4F | #4CC08E | focus |
| `brand-soft` · `brand-soft-foreground` | #E6F2EC · #17573F | #15302A · #8FE0BC | selected filter, vote hover, info alert |
| `link` | #17573F | #6FD3A8 | inline links |
| `inverse` · `inverse-foreground` | #0E1512 · #FFFFFF | #E7EDEA · #0C110F | "Continue" button, Official badge, tooltips |
| `destructive` · `destructive-foreground` · `destructive-soft` | #B42318 · #FFFFFF · #FDECEA | #F97066 · #0C110F · #3A1714 | errors, delete button (solid, text 6.6:1 light / 6.8:1 dark), Hidden |
| `warning` · `warning-soft` · `warning-border` | #86560F · #FBF1DA · #F2D08A | #EFC97A · #3A2E12 · #6B5420 | Awaiting approval |
| `status-{open,under-review,planned,in-progress,shipped,closed}` (+ `-foreground`) | tint / ink pairs | deep tint / light ink | status badges only |

Dark mode: the tokens ship now under `.dark`, but **M1 ships light only** (no theme toggle). In dark mode the accent gets lighter and the text on it turns dark. Never put white text on dark-mode `primary`.
Customer branding (later): public boards may override `--primary`, `--primary-hover`, `--primary-foreground` and `--brand-soft*` per org. Write components so that works: no Evergreen-specific values outside tokens. Launchpad's own pages always use Evergreen.

## 4. Typography

- `next/font/google`: `Instrument_Sans` (variable `--font-instrument-sans`, weights 400–700) and `Geist_Mono` (`--font-geist-mono`). Remove Geist Sans.
- Geist Mono with `tabular-nums` for every number that changes or identifies: vote counts, character counters, IDs.
- Scale: display 34/40 600 -0.025em · h1 28/34 600 -0.02em · h2 20/28 600 · h3 16/24 600 · body 15/24 · bodySm 14/21 · label 13/20 500 · caption 12/16 500 · overline 11/16 600 uppercase +0.08em.
- Sentence case everywhere. No serif, no italic display type.

## 5. Layout, spacing, shape

- 4px grid. Public header 56px. Content max width 960 (board) / 760 (post page) / 640 (admin settings).
- List row: `py-4`, gap 16 between the vote button and the content; body clamped to 2 lines.
- Radius (set in `@theme`, overriding shadcn's calc-based scale): `rounded-sm` 6 chips · `rounded-md` 10 buttons, inputs · `rounded-lg` 12 vote button, alerts · `rounded-xl` 16 cards, composer · `rounded-full` badges, avatars.
- Shadows: `shadow-xs` selected segment · `shadow-sm` menus · `shadow-md` expanded composer and toasts · `shadow-lg` dialogs.
- Every public page must work at 390px wide: toolbars wrap and tap targets are at least 44px.

## 6. Motion

Durations `--dur-instant` 80 · `--dur-fast` 120 · `--dur-base` 200 · `--dur-slow` 320 ms. Easing `--ease-standard` cubic-bezier(.2,.8,.2,1), `--ease-spring` cubic-bezier(.34,1.8,.64,1) (vote arrow only), exit cubic-bezier(.4,0,1,1).
Use CSS transitions (plus `tw-animate-css`, already installed). No motion library in M1.
`globals.css` has a `prefers-reduced-motion` rule that makes everything instant. Don't override it.

### VoteButton (signature, src/components/primitives/VoteButton.tsx)
- A `<button aria-pressed>` with the label "Upvote {title}, {n} votes". 48×56 in lists, 56×64 on the post page. Border `border`, background `card`, hover `brand-soft`, active `scale(.92)`.
- Voted: an absolutely positioned fill layer animates `height 0→100%` (`dur-slow`, standard ease). Text becomes `primary-foreground`, border `primary`.
- The arrow `translateY(-2px) scale(1.12)` with the spring ease.
- Count roll: an 18px-high mask holding a two-line strip [n, n+1], `translateY(0 → -18px)`. On unvote the strip renders [n-1, n] and moves the other way. Key the strip by count so React doesn't reuse the wrong transition.
- State comes from `useOptimistic`. On server failure: revert, add an `is-error` class for a 2px shake (320ms), and show a toast. Never show a spinner.
- Disabled (Closed / Shipped / merged / banned / awaiting approval): `subtle` background, `muted-foreground` text, lock icon for closed states, reason in a tooltip linked via `aria-describedby`.
- Voted + disabled (the user's vote on a post that is now Closed / Shipped / merged; the vote still counts, VOTE-EC-04): keep the `primary` fill, dimmed, with the lock icon; `aria-pressed` stays true. No hover, no motion.

### Composer (src/components/features/Composer.tsx)
- Collapsed: title input + `inverse` "Continue" button.
- Opening (focus or Continue): the wrapper switches `grid-template-rows: 0fr → 1fr` (`dur-slow`). Continue animates `max-width → 0` and fades out. The details field and Cancel / Post idea fade in and move up 6px with a 50–80ms delay. The card shadow goes `xs → md`. No glow.
- Cancel collapses it and keeps the draft (localStorage, keyed by org slug).

### Other motion
- Toast: slide up 8px + fade (`dur-base`), 4s, pause on hover.
- Status badge changes: cross-fade colours (`dur-base`).
- Roadmap "Now" marker: one slow pulse (2.4s). Turned off by reduced motion.

## 7. Components (primitives)

| Primitive | Variants / notes |
|---|---|
| Button | `primary` (one per area), `secondary`, `inverse`, `ghost` (link-like), `destructive` (solid `destructive` + `destructive-foreground`); sizes 38 / 32; loading = disabled + `aria-busy="true"` + spinner + "…ing" label (e.g. "Posting…"), the button keeps its width (no layout shift). The no-spinner rule is for the VoteButton only |
| VoteButton | above |
| StatusBadge | 6 statuses + `awaiting` (clock icon) + `hidden` (eye-off icon) + `official`; text always visible |
| Input / Textarea / Field | label above (13/500), help row with message left and counter right (mono); error = `aria-invalid` + destructive border + `aria-describedby` |
| Alert | `warning` (Awaiting approval), `error`, `info`; icon + text; `role=status`/`alert` |
| Toast | sonner, styled per the Toast card: title + one line, the icon carries the tone |
| Card | `card` background, `border`, radius 16 |
| Segmented control | `muted` track, the selected segment is `card` + `shadow-xs`; radiogroup semantics |

Icons: `lucide-react`, 2px stroke, 16px (14 in meta, 12 in badges). Icon-only buttons need an `aria-label`.

## 8. Copy

Plain and direct, addressed as "you"; the org is named ("the Acme team"). Buttons are verbs ("Post idea", "Comment", "Approve"). Moderation states are **Awaiting approval** and **Hidden**, never "Under review" (that's a status). No emoji.

## 9. Logo

`public/brand/launchpad-logo.svg` (light), `launchpad-logo-dark.svg`, `launchpad-mark*.svg`. Favicon: `src/app/icon.svg` (switches with `prefers-color-scheme`) + `src/app/apple-icon.png` (180). Static files with an extension, so no org-slug clash (OQ-81 covers generated metadata routes). Minimum size 16px, clear space half the mark's width, never recoloured with an org accent.

## 10. Checklist before a UI PR

- [ ] No hex, rgb, px shadow or ms duration in components; tokens only.
- [ ] Accent used only for vote / primary action / focus / selection / links.
- [ ] Keyboard: everything focusable, visible ring, `aria-pressed` on toggles.
- [ ] Contrast AA (axe passes); Lighthouse a11y ≥ 95 on public pages.
- [ ] Works at 390px.
- [ ] Reduced motion: no animation, and state is still clear.
- [ ] Matches the screen in `docs/design/m1.2` (or the spec says why not).
