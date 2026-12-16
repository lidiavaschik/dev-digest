import { describe, it, expect, vi, afterEach } from 'vitest';
import type { LLMProvider, StructuredRequest, StructuredResult, UnifiedDiff } from '@devdigest/shared';
import {
  reviewPullRequest,
  batchDiff,
  LlmCallError,
  ReviewFailedError,
  OpenRouterProvider,
} from '../src/index.js';

/**
 * Guard rails for big diffs and slow / drifting models: an oversized
 * single-pass diff is batched, each call has a deadline, and a failed review
 * keeps the usage it already spent (the trace used to show tokens 0, raw '').
 */

const EMPTY_REVIEW = { verdict: 'approve', summary: 'ok', score: 100, findings: [] };

function fileDiff(path: string, bodyChars: number): string {
  const body = '+' + 'x'.repeat(bodyChars);
  return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -0,0 +1,1 @@\n${body}`;
}

function makeDiff(n: number, bodyChars: number): UnifiedDiff {
  const paths = Array.from({ length: n }, (_, i) => `src/f${i}.ts`);
  return {
    raw: paths.map((p) => fileDiff(p, bodyChars)).join('\n'),
    files: paths.map((path) => ({
      path,
      additions: 1,
      deletions: 0,
      hunks: [{ file: path, oldStart: 0, oldLines: 0, newStart: 1, newLines: 1, newLineNumbers: [1] }],
    })),
  };
}

function provider(impl: (req: StructuredRequest<unknown>) => Promise<StructuredResult<unknown>>): LLMProvider & {
  calls: StructuredRequest<unknown>[];
} {
  const calls: StructuredRequest<unknown>[] = [];
  return {
    id: 'openrouter',
    calls,
    async completeStructured<T>(req: StructuredRequest<T>) {
      calls.push(req as StructuredRequest<unknown>);
      return (await impl(req as StructuredRequest<unknown>)) as StructuredResult<T>;
    },
    async listModels() {
      return [];
    },
    async complete() {
      throw new Error('not used');
    },
    async embed() {
      return [];
    },
  } as LLMProvider & { calls: StructuredRequest<unknown>[] };
}

const ok = (tokens = 10, cost = 0.01) =>
  async (req: StructuredRequest<unknown>): Promise<StructuredResult<unknown>> => ({
    data: EMPTY_REVIEW,
    model: req.model,
    tokensIn: tokens,
    tokensOut: tokens,
    costUsd: cost,
    raw: '{"ok":true}',
    attempts: 1,
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('batchDiff', () => {
  it('packs whole files into batches under the budget, in order', () => {
    const diff = makeDiff(5, 100);
    const batches = batchDiff(diff, 300);
    expect(batches.length).toBeGreaterThan(1);
    const joined = batches.map((b) => b.diffText).join('\n');
    for (const f of diff.files) expect(joined).toContain(`b/${f.path}`);
    for (const b of batches) expect(b.diffText.startsWith('diff --git')).toBe(true);
  });

  it('a file bigger than the budget is its own batch, labelled by path', () => {
    const batches = batchDiff(makeDiff(1, 1000), 100);
    expect(batches).toEqual([expect.objectContaining({ label: 'src/f0.ts' })]);
  });
});

describe('reviewPullRequest — oversized single-pass', () => {
  it('a single-pass diff over the cap is reviewed in batches (map-reduce)', async () => {
    const llm = provider(ok());
    const events: string[] = [];
    const out = await reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff: makeDiff(6, 1000),
      llm,
      strategy: 'single-pass',
      maxSinglePassDiffChars: 3000,
      batchDiffChars: 2500,
      onEvent: (e) => events.push(e.msg),
    });
    expect(out.mode).toBe('map-reduce');
    expect(llm.calls.length).toBe(out.chunks.length);
    expect(llm.calls.length).toBeGreaterThan(1);
    expect(llm.calls.length).toBeLessThan(6); // batched, not one call per file
    expect(events.some((m) => m.startsWith('Diff too large for one pass'))).toBe(true);
  });

  it('a single-pass diff under the cap stays one call', async () => {
    const llm = provider(ok());
    const out = await reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff: makeDiff(3, 100),
      llm,
      strategy: 'single-pass',
    });
    expect(out.mode).toBe('single-pass');
    expect(llm.calls).toHaveLength(1);
  });
});

describe('reviewPullRequest — failures keep usage', () => {
  it('sums earlier chunks + the failed call usage into ReviewFailedError', async () => {
    let n = 0;
    const llm = provider(async (req) => {
      n += 1;
      if (n === 1) return ok(100, 0.5)(req);
      throw new LlmCallError('schema broke', 'schema', {
        tokensIn: 7,
        tokensOut: 3,
        costUsd: 0.25,
        raw: '{"broken"',
        attempts: 3,
      });
    });
    const err = await reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff: makeDiff(2, 100),
      llm,
      strategy: 'map-reduce',
    }).catch((e) => e);
    expect(err).toBeInstanceOf(ReviewFailedError);
    expect(err.message).toBe('schema broke');
    expect(err.usage).toMatchObject({ tokensIn: 107, tokensOut: 103, costUsd: 0.75, attempts: 3 });
    expect(err.usage.raw).toContain('{"broken"');
  });

  it('passes callTimeoutMs to the provider and enforces it itself', async () => {
    vi.useFakeTimers();
    const llm = provider(() => new Promise(() => {})); // never answers, ignores timeoutMs
    const p = reviewPullRequest({
      systemPrompt: 's',
      model: 'm',
      diff: makeDiff(1, 10),
      llm,
      callTimeoutMs: 1000,
    }).catch((e) => e);
    await vi.advanceTimersByTimeAsync(5000);
    const err = await p;
    expect(llm.calls[0]!.timeoutMs).toBe(1000);
    expect(err).toBeInstanceOf(ReviewFailedError);
    expect((err as Error).cause).toBeInstanceOf(LlmCallError);
    expect(((err as Error).cause as LlmCallError).reason).toBe('timeout');
  });
});

describe('OpenRouterProvider', () => {
  function withClient(create: (body: unknown, opts?: { signal?: AbortSignal }) => Promise<unknown>) {
    const p = new OpenRouterProvider('key');
    (p as unknown as { client: unknown }).client = { chat: { completions: { create } } };
    return p;
  }
  it('schema failure after all attempts carries tokens, cost and the last raw output', async () => {
    const p = withClient(async () => ({
      choices: [{ message: { content: 'not json at all' } }],
      usage: { prompt_tokens: 100, completion_tokens: 50, cost: 0.1 },
    }));
    const err = await p.completeStructured(await reqAsync()).catch((e) => e);
    expect(err).toBeInstanceOf(LlmCallError);
    expect(err.reason).toBe('schema');
    expect(err.usage).toMatchObject({ tokensIn: 200, tokensOut: 100, attempts: 2, raw: 'not json at all' });
    expect(err.usage.costUsd).toBeCloseTo(0.2);
  });

  it('timeoutMs aborts the in-flight request and throws a timeout LlmCallError', async () => {
    let signal: AbortSignal | undefined;
    const p = withClient(
      (_body, opts) =>
        new Promise((_, reject) => {
          signal = opts?.signal;
          opts?.signal?.addEventListener('abort', () => reject(new Error('Request was aborted.')));
        }),
    );
    const err = await p.completeStructured(await reqAsync({ timeoutMs: 20 })).catch((e) => e);
    expect(signal?.aborted).toBe(true);
    expect(err).toBeInstanceOf(LlmCallError);
    expect(err.reason).toBe('timeout');
    expect(err.message).toMatch(/did not answer within/);
  });

  async function reqAsync(extra: Partial<StructuredRequest<unknown>> = {}) {
    const { Review } = await import('@devdigest/shared');
    return {
      model: 'm',
      schema: Review,
      schemaName: 'Review',
      messages: [{ role: 'user' as const, content: 'x' }],
      maxRetries: 1,
      ...extra,
    } as StructuredRequest<unknown>;
  }
});
