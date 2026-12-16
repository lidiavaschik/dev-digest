import type { CSSProperties } from "react";

/** Co-located styles for SkillListItem (one row of the agent's skill list). */
export const s = {
  row: (o: {
    checked: boolean;
    dimmed: boolean;
    dragging: boolean;
    dropAbove: boolean;
    dropBelow: boolean;
  }) =>
    ({
      display: "flex",
      alignItems: "center",
      gap: 14,
      padding: "12px 16px",
      borderRadius: 8,
      border: "1px solid var(--border)",
      background: o.checked ? "var(--bg-hover)" : "var(--bg-elevated)",
      opacity: o.dragging ? 0.4 : o.dimmed ? 0.55 : 1,
      boxShadow: o.dropAbove
        ? "inset 0 2px 0 var(--accent)"
        : o.dropBelow
          ? "inset 0 -2px 0 var(--accent)"
          : undefined,
      transition: "background 120ms, opacity 120ms",
    }) satisfies CSSProperties,
  handle: (enabled: boolean) =>
    ({
      display: "grid",
      placeItems: "center",
      padding: 2,
      border: "none",
      background: "transparent",
      color: "var(--text-muted)",
      cursor: enabled ? "grab" : "not-allowed",
      opacity: enabled ? 1 : 0.4,
      flexShrink: 0,
    }) satisfies CSSProperties,
  checkbox: (checked: boolean) =>
    ({
      width: 18,
      height: 18,
      borderRadius: 4,
      border: "1.5px solid " + (checked ? "var(--accent)" : "var(--border-strong)"),
      background: checked ? "var(--accent)" : "transparent",
      display: "grid",
      placeItems: "center",
      padding: 0,
      cursor: "pointer",
      flexShrink: 0,
    }) satisfies CSSProperties,
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    fontWeight: 500,
    color: "var(--text-primary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    cursor: "pointer",
    userSelect: "none",
  } satisfies CSSProperties,
  type: (color: string, bg: string) =>
    ({
      fontSize: 12,
      fontWeight: 500,
      color,
      background: bg,
      padding: "3px 10px",
      borderRadius: 5,
      flexShrink: 0,
    }) satisfies CSSProperties,
  /** Tick on the filled accent checkbox — white reads on the accent in both themes. */
  checkIcon: { color: "#fff" } satisfies CSSProperties,
  badge: { fontSize: 11 } satisfies CSSProperties,
} as const;
