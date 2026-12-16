import type { ConventionCategory, ConventionStatus } from "@devdigest/shared";

/**
 * Triage filters, in the order the chips appear. There is deliberately no
 * "all": a rejected candidate is out of the board — it shows up only when the
 * user opens the Rejected tab on purpose (to undo).
 */
export const FILTERS = ["pending", "accepted", "rejected"] as const;
export type ConventionFilter = (typeof FILTERS)[number];

/** Filter → the statuses it shows. */
export const FILTER_STATUSES: Record<ConventionFilter, ConventionStatus[]> = {
  pending: ["pending"],
  accepted: ["accepted"],
  rejected: ["rejected"],
};

export const CATEGORIES: readonly ConventionCategory[] = [
  "naming",
  "structure",
  "errors",
  "testing",
  "imports",
  "typing",
  "api",
  "general",
];

export const SKELETON_CARDS = 3;

/** Confidence bar colour bands (0..1). */
export const CONFIDENCE_OK = 0.8;
export const CONFIDENCE_WARN = 0.6;
