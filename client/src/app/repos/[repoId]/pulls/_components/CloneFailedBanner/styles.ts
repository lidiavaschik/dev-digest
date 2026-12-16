import type { CSSProperties } from "react";

export const s = {
  banner: {
    margin: "14px 32px 0",
    padding: "10px 14px",
    borderRadius: 8,
    fontSize: 13,
    lineHeight: 1.5,
    background: "var(--crit-bg)",
    border: "1px solid var(--crit)",
    color: "var(--text-primary)",
  } satisfies CSSProperties,
} as const;
