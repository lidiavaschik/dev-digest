import React from "react";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Focus management for a modal dialog that `anchor` sits inside:
 *  - on mount, focus the safe action (the first button under `anchor`, i.e. Cancel);
 *  - while open, Tab / Shift+Tab cycle inside the dialog instead of leaving it;
 *  - on unmount, give focus back to whatever had it before (the trigger).
 */
export function useDialogFocus(anchor: React.RefObject<HTMLElement | null>): void {
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = anchor.current?.closest<HTMLElement>('[role="dialog"]') ?? null;
    anchor.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      const outside = !dialog.contains(active);
      if (e.shiftKey && (active === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [anchor]);
}
