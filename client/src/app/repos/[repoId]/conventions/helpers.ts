/** Pure helpers for the Conventions page. No hooks, no fetch. */
import type { ConventionCandidate } from "@devdigest/shared";
import {
  CONFIDENCE_OK,
  CONFIDENCE_WARN,
  FILTER_STATUSES,
  type ConventionFilter,
} from "./constants";

/** Candidates in the given triage state, highest confidence first. */
export function filterCandidates(
  candidates: ConventionCandidate[],
  filter: ConventionFilter,
): ConventionCandidate[] {
  const allowed = FILTER_STATUSES[filter];
  return candidates.filter((c) => allowed.includes(c.status)).sort((a, b) => b.confidence - a.confidence);
}

export function countByStatus(candidates: ConventionCandidate[]): Record<ConventionFilter, number> {
  return {
    pending: candidates.filter((c) => c.status === "pending").length,
    accepted: candidates.filter((c) => c.status === "accepted").length,
    rejected: candidates.filter((c) => c.status === "rejected").length,
  };
}

/**
 * The filter to land on: pending while there is something to triage, else the
 * accepted rules. Never rejected — a rejected candidate stays out of sight
 * across reloads unless the user opens that tab.
 */
export function defaultFilter(candidates: ConventionCandidate[]): ConventionFilter {
  if (candidates.some((c) => c.status === "pending")) return "pending";
  return candidates.some((c) => c.status === "accepted") ? "accepted" : "pending";
}

/** Accepted ids minus the ones the user deselected — what the next skill is built from. */
/** Ids of every accepted candidate (what "Deselect all" excludes). */
export function acceptedIds(candidates: ConventionCandidate[]): Set<string> {
  return new Set(candidates.filter((c) => c.status === "accepted").map((c) => c.id));
}

export function selectedIds(candidates: ConventionCandidate[], excluded: ReadonlySet<string>): string[] {
  return candidates.filter((c) => c.status === "accepted" && !excluded.has(c.id)).map((c) => c.id);
}

/**
 * The skill that already holds exactly this selection, or null when saving
 * would change something: a newly accepted or edited rule (not linked), a
 * deselected or rejected one (still linked), or no skill yet. Comparing sets —
 * not just "anything unlinked?" — is what catches removals too.
 */
export function upToDateSkill(
  candidates: ConventionCandidate[],
  selected: string[],
): NonNullable<ConventionCandidate["skill"]> | null {
  const linked = candidates.filter((c) => c.skill !== null);
  if (selected.length === 0 || linked.length !== selected.length) return null;
  const chosen = new Set(selected);
  if (!linked.every((c) => chosen.has(c.id))) return null;
  const skill = linked[0]!.skill!;
  return linked.every((c) => c.skill!.id === skill.id) ? skill : null;
}

/** Bar colour for a confidence score. */
export function confidenceColor(confidence: number): string {
  if (confidence >= CONFIDENCE_OK) return "var(--ok)";
  if (confidence >= CONFIDENCE_WARN) return "var(--warn)";
  return "var(--text-muted)";
}

/** `src/api/users.ts` + line 23 → `src/api/users.ts:23` (line is optional). */
export function evidenceLabel(path: string, line?: number | null): string {
  return line ? `${path}:${line}` : path;
}
