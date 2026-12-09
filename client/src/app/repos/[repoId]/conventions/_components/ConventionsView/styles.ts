import type { CSSProperties } from "react";

export const s = {
  page: {
    maxWidth: 1160,
    margin: "0 auto",
    padding: "32px 24px 64px",
    display: "flex",
    flexDirection: "column",
    gap: 20,
  } satisfies CSSProperties,
  list: { display: "flex", flexDirection: "column", gap: 16 } satisfies CSSProperties,
  count: { fontSize: 12, color: "var(--text-muted)", margin: 0 } satisfies CSSProperties,
} as const;
