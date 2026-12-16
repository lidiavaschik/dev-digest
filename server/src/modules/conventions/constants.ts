/**
 * Conventions Extractor — tuning knobs. Sampling is deliberately CODE-ONLY and
 * deterministic: the model never chooses what it reads, so two scans of the
 * same commit see the same bytes and a scan costs a predictable number of
 * tokens.
 */

/** JobRunner kind for one extraction run. */
export const EXTRACT_JOB_KIND = 'conventions.extract';

/** Default name of the skill assembled from accepted candidates. */
export const CONVENTIONS_SKILL_NAME = 'repo-conventions';

/** How many rank-ordered source files go into the sample (repo-intel picks them). */
export const TOP_CODE_SAMPLES = 12;

/**
 * Config files worth their tokens: they state conventions declaratively, so a
 * rule derived from one is checkable and rarely hallucinated. Read in this
 * order; missing ones are skipped silently (most repos have a handful).
 */
export const CONFIG_SAMPLE_PATHS = [
  'package.json',
  'tsconfig.json',
  'eslint.config.mjs',
  'eslint.config.js',
  '.eslintrc.json',
  '.eslintrc.cjs',
  '.eslintrc.js',
  '.prettierrc',
  '.prettierrc.json',
  'prettier.config.js',
  '.editorconfig',
  'biome.json',
  'CONTRIBUTING.md',
  'CLAUDE.md',
  'AGENTS.md',
] as const;

/** Per-file cap on what reaches the prompt. Beyond this a file is truncated. */
export const MAX_FILE_LINES = 220;
export const MAX_FILE_CHARS = 12_000;

/** Cap on the whole rendered sample, so a big repo cannot blow the context. */
export const MAX_SAMPLE_CHARS = 90_000;

/** How many candidates we ask for. More than this is noise, not coverage. */
export const MAX_CANDIDATES = 12;

/** How many previously rejected rules are fed back to the model as negatives. */
export const MAX_REJECTED_IN_PROMPT = 30;

/** Evidence gate — a snippet shorter than this is not identifying enough. */
export const MIN_SNIPPET_CHARS = 8;

/** How many lines of real file content we keep as the displayed evidence. */
export const MAX_SNIPPET_LINES = 8;

/**
 * Model call bounds. EXTRACT_TIMEOUT_MS stays under the JobRunner's own 120s
 * per-attempt timeout so the provider error (not a generic timeout) is what
 * lands in `convention_scans.error`.
 */
export const EXTRACT_TEMPERATURE = 0.1;
/**
 * Output budget. The default cheap model (deepseek-v4-flash) is a reasoning
 * model and its thinking counts as completion tokens: a live scan spent ~7.4k
 * tokens on 8 candidates, and at 4k the JSON was truncated → a second, repair
 * attempt (126s instead of 70s). Headroom is cheaper than a retry.
 */
export const EXTRACT_MAX_TOKENS = 16_000;
export const EXTRACT_TIMEOUT_MS = 180_000;

/**
 * Hard deadline for one whole scan, enforced by the service. Providers may not
 * honour `timeoutMs` (OpenRouterProvider uses its SDK client's own timeout and
 * retries), so the service owns the budget and always finalises the scan row.
 * Live scans with the default model take 60–130s.
 */
export const SCAN_DEADLINE_MS = 240_000;

/**
 * The extract job's JobRunner timeout — above the scan deadline, so the
 * service's own (descriptive) failure always lands first. No job-level retry:
 * runScan records failures instead of throwing, and a retry is a paid call.
 */
export const EXTRACT_JOB_TIMEOUT_MS = SCAN_DEADLINE_MS + 30_000;

/** A queued/running scan older than this was interrupted (e.g. server restart). */
export const STALE_SCAN_MS = 10 * 60_000;

export const SCAN_TIMED_OUT =
  'The model did not answer in time. Re-scan, or pick a faster model for "Conventions" in Settings → Feature Models.';
export const SCAN_INTERRUPTED = 'The scan was interrupted (the server restarted). Re-scan to try again.';

/**
 * Why a scan found nothing to read — three different causes, three different
 * fixes, so the scan says which one it hit instead of a catch-all.
 */
export const NOTHING_TO_SAMPLE =
  'Nothing to sample — the clone has no readable config or source files yet. Wait for repo-intel to finish indexing (or press Refresh on the repository), then re-run the scan.';
export const REPO_NOT_CLONED =
  'Nothing to sample — the repository has not been cloned yet. If it was just added, wait for the clone to finish; otherwise press Refresh on the repository, then re-run the scan.';
export const REPO_CLONE_FAILED_PREFIX = 'Nothing to sample — the repository could not be cloned. ';

export const RE_EXTRACTED_MESSAGE = 'Re-extracted from conventions';
