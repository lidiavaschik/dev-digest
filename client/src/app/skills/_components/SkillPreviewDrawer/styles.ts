import type { CSSProperties } from "react";

export const s = {
  body: { padding: "18px 24px", display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  chips: { display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  chip: { display: "inline-flex", alignItems: "center", gap: 5 } satisfies CSSProperties,
  label: { fontSize: 11, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--text-muted)" } satisfies CSSProperties,
  preview: {
    padding: "16px 18px",
    borderRadius: 10,
    border: "1px solid var(--border)",
    background: "var(--bg-elevated)",
    minWidth: 0,
  } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10, width: "100%" } satisfies CSSProperties,
} as const;
