import type { CSSProperties } from "react";

/** Co-located styles for SkillsTab. */
export const s = {
  wrap: { maxWidth: 1060 } satisfies CSSProperties,
  spacer: { height: 16 } satisfies CSSProperties,
  hint: { fontSize: 13.5, color: "var(--text-muted)", marginBottom: 16 } satisfies CSSProperties,
  list: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  } satisfies CSSProperties,
  empty: {
    padding: "18px 14px",
    borderRadius: 8,
    border: "1px dashed var(--border-strong)",
    fontSize: 13,
    color: "var(--text-muted)",
  } satisfies CSSProperties,
  link: { color: "var(--accent-text)" } satisfies CSSProperties,
} as const;
