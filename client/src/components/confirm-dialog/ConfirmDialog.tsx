/* ConfirmDialog — a destructive-action confirmation in the kit Modal: title,
   message, Cancel / Confirm and the header ✕. Backdrop click, ✕, Cancel and
   Escape all cancel. Labels come from the caller's i18n namespace. */
"use client";

import React from "react";
import { Button, Modal } from "@devdigest/ui";
import { s } from "./styles";

export interface ConfirmDialogProps {
  title: string;
  message: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** The confirmed action is running: Confirm shows a spinner, nothing re-fires. */
  pending?: boolean;
}

const WIDTH = 440;

export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  pending = false,
}: ConfirmDialogProps) {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return (
    <Modal
      width={WIDTH}
      title={title}
      onClose={onCancel}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button kind="danger" icon="Trash" onClick={onConfirm} loading={pending} disabled={pending}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div style={s.body}>{message}</div>
    </Modal>
  );
}
