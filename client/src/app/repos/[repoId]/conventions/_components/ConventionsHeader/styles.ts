import type { CSSProperties } from "react";

export const s = {
  row: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" } satisfies CSSProperties,
  heading: { fontSize: 26, fontWeight: 650, margin: 0, letterSpacing: "-0.01em" } satisfies CSSProperties,
  repoName: { color: "var(--accent-text, var(--accent))" } satisfies CSSProperties,
  meta: { fontSize: 13.5, color: "var(--text-muted)", margin: "6px 0 0" } satisfies CSSProperties,
  summary: { fontSize: 12, color: "var(--text-muted)", margin: "4px 0 0" } satisfies CSSProperties,
  running: {
    marginTop: 14,
    padding: "10px 14px",
    borderRadius: 8,
    fontSize: 13,
    background: "var(--bg-surface)",
    border: "1px solid var(--border)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  failed: {
    marginTop: 14,
    padding: "10px 14px",
    borderRadius: 8,
    fontSize: 13,
    background: "var(--crit-bg)",
    border: "1px solid var(--crit)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
} as const;
