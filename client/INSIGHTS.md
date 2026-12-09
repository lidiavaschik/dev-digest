# INSIGHTS — client
Lessons learned while working in this package (by humans or agents).
Maintained via the engineering-insights skill (.claude/skills/engineering-insights) — read it
before work, add only verified non-obvious lessons after. Newest first within a section.
Keep each entry ≤5 lines. Agents only append; changing, moving to AGENTS.md or deleting existing entries needs the user's OK.

<!-- Entry format:
### YYYY-MM-DD — short title
- What: specific fact / symptom / error text
- Why: cause or rationale
- Rule: what to do next time
- Evidence: path/file.ts:42 · command · commit
- Also in: <other-pkg>/INSIGHTS.md   (cross-package only)
-->

## What Works
<!-- Approaches that proved themselves, ideally after an alternative failed -->

## What Doesn't Work
<!-- Failed approaches / anti-patterns, with the reason -->

## Codebase Patterns
<!-- Non-obvious conventions or decisions with rationale, not already in AGENTS.md -->

### 2026-09-22 — a popover inside the PR-list table must be portalled to <body>
- What: `s.tableCard` sets `overflow: "hidden"` for its rounded corners, so any panel rendered inside a row is clipped at the table edge; the kit `Dropdown` hits the same wall (it is `position: absolute` and click-triggered).
- Why: verified in Chrome — the portalled card paints at y≈12 while the table starts at y≈160, which a descendant of an `overflow: hidden` box cannot do.
- Rule: `createPortal(node, document.body)` + `position: fixed` from `getBoundingClientRect()`, and close on scroll/resize — see toast.tsx / kit/Drawer.tsx for the same pattern.
- Evidence: src/app/repos/[repoId]/pulls/_components/FindingsCell/FindingsHoverCard.tsx:46 · src/app/repos/[repoId]/pulls/styles.ts:108

## Tool & Library Notes
<!-- Quirks of dependencies and tools -->

### 2026-12-09 — `pnpm vitest …` can rewrite pnpm-lock.yaml and drop the security overrides
- What: `pnpm vitest run X` ran an implicit install ("Ignored build scripts: esbuild"), ran no tests, and rewrote the lockfile — the `overrides:` block (postcss, katex) was gone and postcss's specifier was changed.
- Why: local pnpm is 12.4.2 and there is no `packageManager` pin; the overrides live in package.json `pnpm.overrides`, which this pnpm apparently doesn't apply (probable cause, not confirmed).
- Rule: run tests via `./node_modules/.bin/vitest run …` (or check `git status` afterwards); if pnpm-lock.yaml changed unexpectedly, `git checkout -- pnpm-lock.yaml`.
- Evidence: `git diff client/pnpm-lock.yaml` (-overrides, postcss ^8.5.23 → ^8.5.33) · client/package.json:41

### 2026-09-30 — `pnpm build` while `pnpm dev` runs breaks the dev server and tsc
- What: running `pnpm build` (e.g. from a parallel agent) with the dev server up made `/agents` answer 500 until dev recompiled, and `tsc` briefly reported "'/skills' does not satisfy AppRoutes" from stale `.next/types`.
- Why: both write the same `.next/` dir; build overwrites the dev server's chunks and generated route types.
- Rule: NEVER run `pnpm build` against a live `pnpm dev`; if you did, re-request the page / re-run tsc before chasing the error.
- Evidence: `curl localhost:3000/agents` 500 → 200 after recompilation · .next/types/validator.ts

### 2026-09-22 — "close on scroll" closes a popover when you scroll the popover
- What: `window.addEventListener("scroll", close, true)` fired for the hover card's OWN scrollable body, so scrolling the findings list shut it mid-read.
- Why: `scroll` doesn't bubble, so the listener must be capture-phase — and capture runs window→target for EVERY scroll, including inside the popover.
- Rule: in that handler, bail when `cardRef.current?.contains(e.target)`; only a scroll outside the popover should dismiss it.
- Evidence: src/app/repos/[repoId]/pulls/_components/FindingsCell/FindingsCell.tsx:100 · FindingsCell.test.tsx:210 "stays open while its own findings list is scrolled"

### 2026-09-22 — `useRouter: () => ({ push: vi.fn() })` makes navigation unassertable
- What: that next/navigation mock hands out a FRESH spy per `useRouter()` call, so `expect(push).toHaveBeenCalledWith(...)` always sees 0 calls — the test can only prove a click didn't throw.
- Why: the factory runs per call, not per module; the spy the test holds is never the one the component used.
- Rule: hoist one stable spy — `const push = vi.hoisted(() => vi.fn())` + `beforeEach(push.mockClear)` — whenever a test asserts where a click navigates.
- Evidence: src/app/repos/[repoId]/pulls/_components/PRRow/PRRow.test.tsx:16 (hoisted spy; "click reaches the row")

## Recurring Errors & Fixes
<!-- Exact error text → cause → fix -->

## Open Questions
<!-- Unresolved; What + Evidence only; delete once answered -->
