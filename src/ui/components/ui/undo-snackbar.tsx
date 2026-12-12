import * as React from "react";
import { createPortal } from "react-dom";
import { _ } from "@/core/util/i18n";
import { onFileOperationRecorded, onFileUndoApplied, undoFileOperation } from "@/platform/shared/fs-undo";

const SHOW_MS = 7000;

/**
 * "Moved 3 items to Trash — Undo", at the bottom of the window that did it,
 * for a few seconds. Only the focused Folders window shows it.
 */
export function UndoSnackbar({ active }: { active: boolean }) {
  const [message, setMessage] = React.useState<string | null>(null);
  const activeRef = React.useRef(active);
  activeRef.current = active;

  React.useEffect(
    () =>
      onFileOperationRecorded((text) => {
        setMessage(activeRef.current ? text : null);
      }),
    [],
  );

  // Undone another way (Ctrl+Z, the menu): its button would undo something else.
  React.useEffect(() => onFileUndoApplied(() => setMessage(null)), []);

  React.useEffect(() => {
    if (message === null) return;
    const timer = window.setTimeout(() => setMessage(null), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [message]);

  // Another operation, or Undo from the menu, makes this one stale.
  if (message === null || !active || typeof document === "undefined") return null;
  return createPortal(
    <div
      role="status"
      data-slot="undo-snackbar"
      className="ui-material-menu pointer-events-auto fixed bottom-4 left-1/2 z-[450] flex -translate-x-1/2 items-center gap-3 rounded-ui-box py-2 pr-2 pl-4 text-ui-label shadow-ui-menu"
    >
      <span className="text-ui-body">{message}</span>
      <button
        type="button"
        onClick={() => {
          setMessage(null);
          void undoFileOperation();
        }}
        className="rounded-ui-control px-2 py-1 text-ui-body font-semibold text-ui-accent hover:bg-ui-accent/15"
      >
        {_("Undo")}
      </button>
    </div>,
    document.body,
  );
}
