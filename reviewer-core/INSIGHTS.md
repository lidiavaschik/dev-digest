# INSIGHTS — reviewer-core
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

### 2026-09-29 — wrapping `skills` / `memory` in `<untrusted>` disarms them
- What: the obvious "fix" for community skill bodies reaching the prompt unwrapped is to send them through `wrapUntrusted` like the diff. It silently breaks reviews: INJECTION_GUARD tells the model everything inside those delimiters is DATA and to ignore instructions in it — and a skill IS instructions ("flag secrets", "check for N+1").
- Why: the guard's blast radius is the delimiter, so wrapping is only correct for content the model must not obey. Skills and memory are content it must obey.
- Rule: never wrap skills/memory as untrusted. Neutralize delimiters inside them (`neutralizeDelimiters`, so a body can't forge or close a block) and vet what a community skill *says* at install time, not in prompt assembly.
- Evidence: src/prompt.ts (skillsBlock/memoryBlock comment) · test/prompt.test.ts "neutralizes delimiters in a skill body without wrapping skills as data"

## Codebase Patterns
<!-- Non-obvious conventions or decisions with rationale, not already in AGENTS.md -->

## Tool & Library Notes
<!-- Quirks of dependencies and tools -->

### 2026-12-10 — a ~100k-token single-pass diff makes a reasoning model stall AND break the schema
- What: General Reviewer (deepseek-v4-flash, single-pass) on a 77-file / 305k-char diff spent ~140k completion tokens and ~15 min per attempt; its JSON drifted (`"…"\n    ,`), so it needed repair, and one run failed all 3 attempts after 44 min. The trace then showed tokens 0 / raw '', because a bare `Error` dropped the usage.
- Why: the size of the reasoning grows with the diff, not with the prompt as a whole (PR #3 had 120k input tokens and finished in 6s). No `max_tokens` or deadline was set on the review path, and review runs are not JobRunner jobs, so nothing bounded them.
- Rule: keep one call's diff small (`DEFAULT_MAX_SINGLE_PASS_DIFF_CHARS` → batched map-reduce), give each call a deadline (`callTimeoutMs` → OpenRouter aborts via `AbortSignal`), and throw `LlmCallError` / `ReviewFailedError` with usage, never a bare Error.
- Evidence: src/review/run.ts batchDiff/withDeadline · src/llm/openrouter.ts · src/llm/errors.ts · test/run-limits.test.ts · server/test/reviews.it.test.ts "keeps the tokens"

### 2026-10-13 — LLM wall-clock: OpenRouter ignores `timeoutMs`; reasoning models eat `max_tokens`
- What: a conventions call ran 126s (2 attempts) against a 120s job timeout. `OpenRouterProvider.completeStructured` never reads `req.timeoutMs` (SDK client default 90s + 2 SDK retries, plus its own repair loop), and deepseek-v4-flash spent ~7.4k completion tokens (thinking) on 8 items, so `max_tokens: 4000` truncated the JSON → repair attempt.
- Why: reasoning tokens count as completion tokens; a truncated structured reply is a schema failure, which triggers a full re-prompt.
- Rule: enforce your own deadline (Promise.race) below the job timeout, size `max_tokens` for reasoning (≥3× the visible output), and register long jobs with `jobs.register(kind, fn, { timeoutMs })`.
- Evidence: src/llm/openrouter.ts completeStructured · server/src/modules/conventions/constants.ts SCAN_DEADLINE_MS
- Also in: server/INSIGHTS.md

## Recurring Errors & Fixes
<!-- Exact error text → cause → fix -->

## Open Questions
<!-- Unresolved; What + Evidence only; delete once answered -->
