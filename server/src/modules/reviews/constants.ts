/**
 * Review module constants.
 */

/**
 * Studio review strategy. 'single-pass' = send the WHOLE diff in ONE LLM call.
 * We deliberately do NOT use 'auto'/map-reduce by default: map-reduce makes one
 * call PER FILE, which is slow and fragile (any single file's transient 5xx
 * fails the entire run) and unnecessary — the whole diff already fits the
 * model's context.
 */
export const REVIEW_STRATEGY = 'single-pass' as const;

/**
 * Deadline for ONE review LLM call (repair re-prompts included). Review runs
 * are not JobRunner jobs, so nothing else bounds them: a reasoning model on a
 * 100k-token diff ran three ~15-min attempts (44 min) before failing. Oversized
 * diffs are batched by the engine, so a healthy call finishes well inside this.
 */
export const REVIEW_CALL_TIMEOUT_MS = 6 * 60_000;
