/**
 * Typed LLM failures that keep what the failed call COST and RETURNED.
 *
 * A bare `Error` loses the usage of a call that did run: a review that burned
 * three 100k-token attempts and then failed schema validation showed
 * "tokens 0 / raw ''" in its trace. These errors carry the usage so the caller
 * can persist it next to the error message.
 */

export interface LlmUsage {
  tokensIn: number;
  tokensOut: number;
  /** USD, or null when no attempt reported a cost. */
  costUsd: number | null;
  /** The last raw model output (may be empty, e.g. a timeout before any reply). */
  raw: string;
  /** Attempts made, repair re-prompts included. */
  attempts: number;
}

export type LlmFailureReason = 'schema' | 'timeout';

/** A structured LLM call that failed after running: schema never matched, or the deadline hit. */
export class LlmCallError extends Error {
  constructor(
    message: string,
    readonly reason: LlmFailureReason,
    readonly usage: LlmUsage,
  ) {
    super(message);
    this.name = 'LlmCallError';
  }
}

/**
 * A review that failed part-way. `usage` sums every call made before the
 * failure (earlier map-reduce chunks + the failed call's own usage when the
 * provider reported it). The message is the cause's, unchanged.
 */
export class ReviewFailedError extends Error {
  constructor(
    cause: unknown,
    readonly usage: LlmUsage,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'ReviewFailedError';
  }
}

export function timeoutMessage(schemaName: string, timeoutMs: number): string {
  return `The model did not answer within ${Math.round(timeoutMs / 1000)}s (${schemaName}). Try a faster or non-reasoning model for this agent, or the map-reduce strategy.`;
}
