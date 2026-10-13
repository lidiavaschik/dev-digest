/** Rough client-side token estimate (≈4 chars/token) used while a skill body is unsaved. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
