import * as React from "react";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";

export interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Use fixed positioning for shell-level overlays (e.g. Dock, Desktop). */
  fixed?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal confirmation dialog for destructive or irreversible actions.
 * Focuses the Cancel button by default so pressing Enter never confirms accidentally.
 * Styled via `styles/components/modal-prompt.css`.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  fixed = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = React.useId();
  const cancelRef = React.useRef<HTMLButtonElement | null>(null);

  React.useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-fixed={fixed ? "" : undefined}
      onClick={onCancel}
      className="ui-modal-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="ui-modal-card"
      >
        <h2 id={titleId} className="ui-modal-title">
          {title}
        </h2>
        <p className="ui-modal-description">{description}</p>
        <div className="ui-modal-actions">
          <Button ref={cancelRef} type="button" variant="secondary" onClick={onCancel}>
            {cancelLabel ?? _("Cancel")}
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
