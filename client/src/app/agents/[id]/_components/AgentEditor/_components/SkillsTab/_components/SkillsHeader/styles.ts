import type { CSSProperties } from "react";

/** Co-located styles for SkillsHeader. */
export const s = {
  header: { display: "flex", alignItems: "center", gap: 14, marginBottom: 14 } satisfies CSSProperties,
  h2: { fontSize: 20, fontWeight: 700 } satisfies CSSProperties,
  counter: {
    fontSize: 13,
    fontWeight: 600,
    color: "var(--accent-text)",
    background: "var(--accent-bg)",
    padding: "3px 10px",
    borderRadius: 6,
  } satisfies CSSProperties,
  saving: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  filter: {
    marginLeft: "auto",
    width: 300,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 12px",
    borderRadius: 7,
    border: "1px solid var(--border-strong)",
    background: "var(--bg-elevated)",
  } satisfies CSSProperties,
  filterIcon: { color: "var(--text-muted)", flexShrink: 0 } satisfies CSSProperties,
  filterInput: {
    flex: 1,
    minWidth: 0,
    border: "none",
    outline: "none",
    background: "transparent",
    color: "var(--text-primary)",
    fontSize: 13.5,
  } satisfies CSSProperties,
} as const;
