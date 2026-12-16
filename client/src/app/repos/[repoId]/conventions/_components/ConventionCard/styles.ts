import type { CSSProperties } from "react";
import type { ConventionStatus } from "@devdigest/shared";

const ACCENT: Record<ConventionStatus, string> = {
  pending: "var(--border-strong)",
  accepted: "var(--ok)",
  rejected: "var(--crit)",
};

export const s = {
  card: (status: ConventionStatus): CSSProperties => ({
    display: "flex",
    gap: 20,
    padding: "20px 22px",
    background: "var(--bg-elevated)",
    border: "1px solid var(--border)",
    borderLeft: `3px solid ${ACCENT[status]}`,
    borderRadius: 10,
    opacity: status === "rejected" ? 0.65 : 1,
    flexWrap: "wrap",
  }),
  main: { flex: "1 1 420px", minWidth: 0 } satisfies CSSProperties,
  titleRow: { display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" } satisfies CSSProperties,
  rule: { fontSize: 15, fontWeight: 600, fontStyle: "italic", color: "var(--text-primary)" } satisfies CSSProperties,
  rationale: { fontSize: 13, color: "var(--text-secondary)", margin: "0 0 12px" } satisfies CSSProperties,
  evidence: { border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", background: "var(--bg-surface)" } satisfies CSSProperties,
  evidenceHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    borderBottom: "1px solid var(--border)",
    fontSize: 12,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  evidenceLink: { display: "inline-flex", alignItems: "center", gap: 6, color: "inherit", textDecoration: "none" } satisfies CSSProperties,
  spacer: { flex: 1 } satisfies CSSProperties,
  code: { margin: 0, padding: "12px 14px", fontSize: 12.5, lineHeight: 1.6, overflowX: "auto", whiteSpace: "pre" } satisfies CSSProperties,
  confidenceRow: { display: "flex", alignItems: "center", gap: 12, marginTop: 12, fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  confidenceBar: { width: 140 } satisfies CSSProperties,
  actions: { display: "flex", flexDirection: "column", gap: 8, flex: "0 0 180px" } satisfies CSSProperties,
  editRow: { display: "flex", gap: 8, marginTop: 4 } satisfies CSSProperties,
} as const;
