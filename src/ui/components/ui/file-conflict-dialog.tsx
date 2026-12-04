import * as React from "react";
import { _ } from "@/core/util/i18n";
import type { FsConflictPolicy } from "@/platform/shared/fs-bridge";
import { Button } from "@/ui/components/ui/button";

export interface FileConflictDialogProps {
  conflictNames: readonly string[];
  action: "copy" | "move";
  /** Use fixed positioning for shell-level overlays (e.g. Desktop). */
  fixed?: boolean;
  onResolve: (policy: FsConflictPolicy) => void;
  onCancel: () => void;
}

/**
 * Modal conflict prompt shown when copying or moving into a folder with colliding names.
 * Styled via `styles/components/modal-prompt.css`.
 */
export function FileConflictDialog({
  conflictNames,
  fixed = false,
  onResolve,
  onCancel,
}: FileConflictDialogProps) {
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

  const single = conflictNames.length <= 1;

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
        data-size="sm"
        className="ui-modal-card"
      >
        <h2 id={titleId} className="ui-modal-title">
          {single ? _("File Already Exists") : _("Files Already Exist")}
        </h2>
        <p className="ui-modal-description">
          {single
            ? _("\"%s\" already exists in this folder.", conflictNames[0] ?? "")
            : _("%d items already exist in this folder.", conflictNames.length)}
        </p>
        <div className="ui-modal-actions">
          <Button ref={cancelRef} type="button" variant="secondary" onClick={onCancel}>
            {_("Cancel")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => onResolve("skip")}>
            {_("Skip")}
          </Button>
          <Button type="button" variant="default" onClick={() => onResolve("rename")}>
            {_("Keep Both")}
          </Button>
          <Button type="button" variant="destructive" onClick={() => onResolve("replace")}>
            {_("Replace")}
          </Button>
        </div>
      </div>
    </div>
  );
}
