import type { CSSProperties } from "react";

export const s = {
  body: { display: "flex", flexDirection: "column", padding: 24 } satisfies CSSProperties,
  banner: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "12px 16px",
    marginBottom: 20,
    borderRadius: 8,
    fontSize: 13,
    background: "var(--accent-bg, var(--bg-surface))",
    border: "1px solid var(--border)",
    color: "var(--text-secondary)",
  } satisfies CSSProperties,
  bannerIcon: { color: "var(--accent)", flexShrink: 0 } satisfies CSSProperties,
  twoCol: { display: "flex", gap: 24, flexWrap: "wrap" } satisfies CSSProperties,
  col: { flex: "1 1 240px" } satisfies CSSProperties,
  footer: { display: "flex", alignItems: "center", gap: 10, width: "100%" } satisfies CSSProperties,
  footerHint: { fontSize: 12, color: "var(--text-muted)" } satisfies CSSProperties,
  footerActions: { marginLeft: "auto", display: "flex", gap: 10 } satisfies CSSProperties,
} as const;
