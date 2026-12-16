import type { CSSProperties } from "react";

export const s = {
  body: { padding: "18px 24px", fontSize: 14, lineHeight: 1.55, color: "var(--text-secondary)" } satisfies CSSProperties,
  footer: { display: "flex", justifyContent: "flex-end", gap: 10, width: "100%" } satisfies CSSProperties,
} as const;
