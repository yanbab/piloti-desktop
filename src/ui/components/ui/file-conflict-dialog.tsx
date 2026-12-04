import * as React from "react";
import { _ } from "@/core/util/i18n";
import type { FsConflictPolicy } from "@/platform/shared/fs-bridge";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";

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
  const single = conflictNames.length <= 1;

  return (
    <ModalSheet
      scope={fixed ? "fixed" : "window"}
      size="sm"
      labelledBy={titleId}
      onDismiss={onCancel}
      dismissOnBackdrop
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
        <Button autoFocus type="button" variant="secondary" onClick={onCancel}>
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
    </ModalSheet>
  );
}
