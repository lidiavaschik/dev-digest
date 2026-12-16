import type {
  Finding,
  LLMProvider,
  PromptAssembly,
  Review,
  RunEventKind,
  UnifiedDiff,
} from '@devdigest/shared';
import { Review as ReviewSchema } from '@devdigest/shared';
import { assemblePrompt } from '../prompt.js';
import { groundFindings, groundingSummary } from '../grounding.js';
import { reduceReviews, scoreFromFindings, sliceDiff } from './reduce.js';
import { LlmCallError, ReviewFailedError, timeoutMessage } from '../llm/errors.js';

/**
 * reviewPullRequest — the review engine entry point.
 *
 * given (diff + resolved agent inputs + injected LLM) → grounded Review.
 *
 * This is the pure core lifted out of the server's `ReviewService.runOneAgent`:
 * assemble prompt → single-pass OR map-reduce per file → reduce → SHARED
 * citation-grounding gate. It performs NO I/O beyond the injected LLM provider
 * (no DB, GitHub, fs, memory retrieval, intent, or persistence) — those stay in
 * the caller (server persists + streams SSE; runner posts + writes an artifact).
 *
 * Skill bodies / memory / specs are RESOLVED strings here: the caller turns
 * AgentManifest skill slugs into bodies (DB in the studio, fs in the runner).
 */

/** Default map-reduce threshold (matches the server's FILE_MAP_THRESHOLD_LINES). */
export const DEFAULT_MAP_THRESHOLD_LINES = 400;
/** Default structured-output reprompt retries (matches REVIEW_MAX_RETRIES). */
export const DEFAULT_REVIEW_MAX_RETRIES = 2;
/**
 * Largest diff (raw chars) still sent in ONE call. Above it, a 'single-pass'
 * review falls back to map-reduce in batches. A 77-file / ~305k-char diff
 * (~100k tokens) made a reasoning model think for ~15 min per attempt (~140k
 * completion tokens) and drift out of the JSON schema.
 */
export const DEFAULT_MAX_SINGLE_PASS_DIFF_CHARS = 120_000;
/** Target size of one batch when an oversized single-pass diff is split. */
export const DEFAULT_BATCH_DIFF_CHARS = 60_000;
/**
 * Extra time the engine's own deadline waits beyond `callTimeoutMs`, so a
 * provider that honours the timeout reports first, with its usage attached.
 */
const ENGINE_DEADLINE_GRACE_MS = 2_000;

export type ReviewStrategy = 'auto' | 'single-pass' | 'map-reduce';
export type ReviewMode = 'single-pass' | 'map-reduce';

/** Progress event emitted during a review (server → SSE bus, runner → log). */
export interface ReviewEvent {
  kind: RunEventKind;
  msg: string;
  data?: unknown;
}

export interface ReviewInput {
  /** Agent system prompt (trusted). */
  systemPrompt: string;
  /** Model id understood by the injected provider (e.g. 'deepseek/deepseek-v4-flash'). */
  model: string;
  /** The PR's unified diff (already parsed; hunks carry new-side line numbers). */
  diff: UnifiedDiff;
  /** Injected LLM provider (OpenRouter in CI, OpenAI/Anthropic in the studio). */
  llm: LLMProvider;
  /** 'auto' (default) picks single-pass unless the diff is large + multi-file. */
  strategy?: ReviewStrategy;
  /** Resolved skill bodies (NOT slugs). */
  skills?: string[];
  /** Curated memory items. */
  memory?: string[];
  /** Project-context spec chunks (untrusted; delimiter-wrapped downstream). */
  specs?: string[];
  /**
   * Optional callers-of-changed-symbols digest (T1.3). Untrusted; rendered
   * before the diff section. Empty/undefined → section omitted.
   */
  callers?: string;
  /**
   * Optional repo skeleton / map (T3). Untrusted; rendered before the project
   * context section. Empty/undefined → section omitted.
   */
  repoMap?: string;
  /** PR author's description/body (untrusted; truncated + delimiter-wrapped in
      the prompt). Empty/undefined → section omitted. */
  prDescription?: string;
  /** Task framing line, e.g. "Review PR #482 …". */
  task?: string;
  /** Override the structured-output retry budget. */
  maxRetries?: number;
  /** Override the map-reduce line threshold. */
  mapThresholdLines?: number;
  /** Override the single-pass size cap (raw diff chars); above it the diff is batched. */
  maxSinglePassDiffChars?: number;
  /** Override the batch size used when an oversized single-pass diff is split. */
  batchDiffChars?: number;
  /**
   * Deadline for ONE structured LLM call (repair re-prompts included). Passed to
   * the provider as `timeoutMs` and also enforced by the engine, for providers
   * that ignore it. Unset → no deadline.
   */
  callTimeoutMs?: number;
  /**
   * OpenRouter session id — forwarded on every LLM call so all chunks of this
   * review group into one session in the OpenRouter dashboard.
   */
  sessionId?: string;
  /** Progress sink. */
  onEvent?: (e: ReviewEvent) => void;
  /**
   * Cancellation checkpoint, called before each (expensive) chunk LLM call.
   * Supply a function that THROWS to abort mid-run (the caller owns the error
   * type, e.g. the server's RunCancelledError); the engine stays agnostic.
   */
  checkCancelled?: () => void;
}

export interface ReviewOutcome {
  /** The reduced, GROUNDED review (findings that survived the citation gate). */
  review: Review;
  /** Human-readable grounding summary, e.g. "3/4 passed". */
  grounding: string;
  /** Findings dropped by grounding, with reasons (for logs / "never go silent"). */
  dropped: { finding: Finding; reason: string }[];
  /** Which path ran. */
  mode: ReviewMode;
  /** Prompt assembly (for the run trace). Single-pass: the one call; map-reduce: the whole-diff assembly. */
  assembly: PromptAssembly;
  /** Per-chunk labels (for the run trace's tool_calls). */
  chunks: { label: string }[];
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
  /** Joined raw model outputs (for the run trace). */
  raw: string;
}

/**
 * Group the diff's files, in order, into batches of at most `maxChars` raw diff
 * text. A single file larger than the budget becomes its own batch, because a
 * file is never split.
 */
export function batchDiff(diff: UnifiedDiff, maxChars: number): { label: string; diffText: string }[] {
  const batches: { paths: string[]; text: string[]; size: number }[] = [];
  for (const f of diff.files) {
    const slice = sliceDiff(diff, f.path);
    const last = batches[batches.length - 1];
    if (last && last.size + slice.length <= maxChars) {
      last.paths.push(f.path);
      last.text.push(slice);
      last.size += slice.length + 1;
    } else {
      batches.push({ paths: [f.path], text: [slice], size: slice.length });
    }
  }
  return batches.map((b, i) => ({
    label:
      b.paths.length === 1
        ? b.paths[0]!
        : `batch ${i + 1}/${batches.length} (${b.paths.length} files)`,
    diffText: b.text.join('\n'),
  }));
}

/** Race `p` against a timer; the timer's error carries no usage (the provider's would). */
function withDeadline<T>(p: Promise<T>, ms: number, schemaName: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new LlmCallError(timeoutMessage(schemaName, ms), 'timeout', {
            tokensIn: 0,
            tokensOut: 0,
            costUsd: null,
            raw: '',
            attempts: 0,
          }),
        ),
      ms + ENGINE_DEADLINE_GRACE_MS,
    );
  });
  return Promise.race([p, deadline]).finally(() => clearTimeout(timer));
}

function selectMode(strategy: ReviewStrategy, diff: UnifiedDiff, threshold: number): ReviewMode {
  if (strategy === 'single-pass') return 'single-pass';
  if (strategy === 'map-reduce') return diff.files.length > 1 ? 'map-reduce' : 'single-pass';
  // auto: map-reduce only when the diff is both large AND multi-file (else 1 call).
  const totalLines = diff.files.reduce((n, f) => n + f.additions + f.deletions, 0);
  return totalLines > threshold && diff.files.length > 1 ? 'map-reduce' : 'single-pass';
}

export async function reviewPullRequest(input: ReviewInput): Promise<ReviewOutcome> {
  const threshold = input.mapThresholdLines ?? DEFAULT_MAP_THRESHOLD_LINES;
  const maxRetries = input.maxRetries ?? DEFAULT_REVIEW_MAX_RETRIES;
  let mode = selectMode(input.strategy ?? 'auto', input.diff, threshold);
  const emit = (kind: RunEventKind, msg: string, data?: unknown) =>
    input.onEvent?.({ kind, msg, data });

  const promptParts = {
    system: input.systemPrompt,
    skills: input.skills,
    memory: input.memory,
    specs: input.specs,
    callers: input.callers,
    repoMap: input.repoMap,
    prDescription: input.prDescription,
    task: input.task,
  };

  // Whole-diff assembly is the trace default; overwritten below for single-pass.
  let assembly: PromptAssembly = assemblePrompt({ ...promptParts, diff: input.diff.raw }).assembly;

  // A single-pass diff too big for one call is batched instead: one huge prompt
  // is what made reasoning models stall for minutes and break the schema.
  const maxSinglePass = input.maxSinglePassDiffChars ?? DEFAULT_MAX_SINGLE_PASS_DIFF_CHARS;
  const oversized =
    mode === 'single-pass' && input.diff.files.length > 1 && input.diff.raw.length > maxSinglePass;
  if (oversized) mode = 'map-reduce';

  const chunks = oversized
    ? batchDiff(input.diff, input.batchDiffChars ?? DEFAULT_BATCH_DIFF_CHARS)
    : mode === 'map-reduce'
      ? input.diff.files.map((f) => ({ label: f.path, diffText: sliceDiff(input.diff, f.path) }))
      : [{ label: 'all files', diffText: input.diff.raw }];

  emit(
    'info',
    oversized
      ? `Diff too large for one pass (${Math.round(input.diff.raw.length / 1000)}k chars > ${Math.round(maxSinglePass / 1000)}k) → map-reduce in ${chunks.length} batch(es)`
      : mode === 'map-reduce'
        ? `Large diff → map-reduce over ${input.diff.files.length} files`
        : `Reviewing ${input.diff.files.length} changed file(s) in one pass`,
  );

  const partials: Review[] = [];
  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd: number | null = 0;
  const raws: string[] = [];

  for (const chunk of chunks) {
    // Cancellation checkpoint — stop before the next (expensive) LLM call.
    input.checkCancelled?.();
    // 'map:' prefix only for the map-reduce path (one call per file). In
    // single-pass there is exactly one chunk (the whole diff) — don't mislabel it.
    emit(
      'tool',
      mode === 'map-reduce' ? `map: reviewing ${chunk.label}` : `Reviewing ${chunk.label} in one pass`,
      { file: chunk.label },
    );
    const a = assemblePrompt({ ...promptParts, diff: chunk.diffText });
    if (mode === 'single-pass') assembly = a.assembly;
    const call = input.llm.completeStructured<Review>({
      model: input.model,
      schema: ReviewSchema,
      schemaName: 'Review',
      messages: a.messages,
      maxRetries,
      ...(input.callTimeoutMs ? { timeoutMs: input.callTimeoutMs } : {}),
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
    });
    let res: Awaited<typeof call>;
    try {
      res = input.callTimeoutMs ? await withDeadline(call, input.callTimeoutMs, 'Review') : await call;
    } catch (err) {
      // Keep what was already spent: earlier chunks + this call's own usage.
      const spent = err instanceof LlmCallError ? err.usage : null;
      const failedRaw = spent?.raw ? [spent.raw] : [];
      throw new ReviewFailedError(err, {
        tokensIn: tokensIn + (spent?.tokensIn ?? 0),
        tokensOut: tokensOut + (spent?.tokensOut ?? 0),
        costUsd: costUsd == null || (spent && spent.costUsd == null) ? null : costUsd + (spent?.costUsd ?? 0),
        raw: [...raws, ...failedRaw].join('\n---\n'),
        attempts: spent?.attempts ?? 0,
      });
    }
    tokensIn += res.tokensIn;
    tokensOut += res.tokensOut;
    costUsd = costUsd == null || res.costUsd == null ? null : costUsd + res.costUsd;
    raws.push(res.raw);
    partials.push(res.data);
    emit('result', `${chunk.label}: ${res.data.findings.length} candidate finding(s)`);
  }

  const merged = reduceReviews(partials);
  emit(
    'result',
    `Reduced to ${merged.findings.length} finding(s); verdict=${merged.verdict}, score=${merged.score}`,
  );

  // SHARED citation-grounding gate (the only post-step; not duplicated per strategy).
  const ground = groundFindings(merged.findings, input.diff);
  const grounding = groundingSummary(ground);
  for (const d of ground.dropped) {
    emit('info', `grounding dropped "${d.finding.title}": ${d.reason}`);
  }
  emit('result', `Citation grounding: ${grounding}`);

  // Score is derived from the findings that SURVIVED grounding (not the model's
  // self-reported number, and not the pre-grounding set) so the score, the
  // findings list, and the deterministic event always agree.
  return {
    review: { ...merged, findings: ground.kept, score: scoreFromFindings(ground.kept) },
    grounding,
    dropped: ground.dropped,
    mode,
    assembly,
    chunks: chunks.map((c) => ({ label: c.label })),
    tokensIn,
    tokensOut,
    costUsd,
    raw: raws.join('\n---\n'),
  };
}
