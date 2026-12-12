import * as React from "react";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";

export interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Not possible, or not yet. */
  confirmDisabled?: boolean;
  /** Use fixed positioning for shell-level overlays (e.g. Dock, Desktop). */
  fixed?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal confirmation dialog for destructive or irreversible actions.
 * Focuses the Cancel button by default so pressing Enter never confirms accidentally.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  confirmDisabled = false,
  fixed = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = React.useId();

  return (
    <ModalSheet
      scope={fixed ? "fixed" : "window"}
      labelledBy={titleId}
      onDismiss={onCancel}
      dismissOnBackdrop
    >
      <h2 id={titleId} className="ui-modal-title">
        {title}
      </h2>
      <p className="ui-modal-description">{description}</p>
      {children}
      <div className="ui-modal-actions">
        <Button autoFocus type="button" variant="secondary" onClick={onCancel}>
          {cancelLabel ?? _("Cancel")}
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "default"}
          disabled={confirmDisabled}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </ModalSheet>
  );
}
