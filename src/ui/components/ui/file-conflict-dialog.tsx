import * as React from "react";
import { _ } from "@/core/util/i18n";
import type { FsConflictPolicy } from "@/platform/shared/fs-bridge";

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
      onClick={onCancel}
      className={`${
        fixed ? "fixed inset-0 z-[700]" : "absolute inset-0 z-30"
      } flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-ui-border bg-ui-overlay/95 p-5 shadow-2xl backdrop-blur-2xl"
      >
        <h2 id={titleId} className="text-ui-title font-semibold text-ui-label">
          {single ? _("File Already Exists") : _("Files Already Exist")}
        </h2>
        <p className="mt-1.5 text-ui-body text-ui-label-secondary">
          {single
            ? _("\"%s\" already exists in this folder.", conflictNames[0] ?? "")
            : _("%d items already exist in this folder.", conflictNames.length)}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
          >
            {_("Cancel")}
          </button>
          <button
            type="button"
            onClick={() => onResolve("skip")}
            className="rounded-ui-control bg-black/8 px-3 py-1.5 text-ui-body font-medium text-ui-label transition-colors hover-fill:bg-black/14 dark:bg-white/10 dark:hover-fill:bg-white/16"
          >
            {_("Skip")}
          </button>
          <button
            type="button"
            onClick={() => onResolve("rename")}
            className="rounded-ui-control bg-ui-accent px-3 py-1.5 text-ui-body font-medium text-white transition-opacity hover-fill:opacity-90"
          >
            {_("Keep Both")}
          </button>
          <button
            type="button"
            onClick={() => onResolve("replace")}
            className="rounded-ui-control bg-red-600 px-3 py-1.5 text-ui-body font-medium text-white transition-colors hover-fill:bg-red-500"
          >
            {_("Replace")}
          </button>
        </div>
      </div>
    </div>
  );
}

