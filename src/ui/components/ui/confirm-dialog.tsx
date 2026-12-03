import * as React from "react";
import { _ } from "@/core/util/i18n";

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
      onClick={onCancel}
      className={`${
        fixed ? "fixed inset-0 z-[700]" : "absolute inset-0 z-30"
      } flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs rounded-2xl border border-ui-border bg-ui-overlay/95 p-5 shadow-2xl backdrop-blur-2xl"
      >
        <h2
          id={titleId}
          className="text-ui-title font-semibold text-ui-label"
        >
          {title}
        </h2>
        <p className="mt-1.5 text-ui-body text-ui-label-secondary">
          {description}
        </p>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
          >
            {cancelLabel ?? _("Cancel")}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={
              destructive
                ? "rounded-ui-control bg-red-600 px-3 py-1.5 text-ui-body font-medium text-white transition-colors hover-fill:bg-red-500"
                : "rounded-ui-control bg-ui-accent px-3 py-1.5 text-ui-body font-medium text-white transition-opacity hover-fill:opacity-90"
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

