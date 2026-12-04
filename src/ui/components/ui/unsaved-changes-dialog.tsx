import * as React from "react";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";

/**
 * Modal "Save Changes?" prompt rendered inside an app window.
 * Shared by apps that block window close while they hold unsaved edits.
 */
export function UnsavedChangesDialog({
  onSave,
  onDiscard,
  onCancel,
}: {
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const titleId = React.useId();

  return (
    <ModalSheet labelledBy={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="ui-modal-title">
        {_("Save Changes?")}
      </h2>
      <p className="ui-modal-description">
        {_("This document has unsaved changes. Save before closing?")}
      </p>
      <div className="ui-modal-actions">
        <Button type="button" variant="destructive" onClick={onDiscard}>
          {_("Discard")}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {_("Cancel")}
        </Button>
        <Button autoFocus type="button" onClick={onSave}>
          {_("Save")}
        </Button>
      </div>
    </ModalSheet>
  );
}

/** Shown instead of saving over what another program wrote. */
export function FileChangedDialog({
  onOverwrite,
  onReload,
  onCancel,
}: {
  onOverwrite: () => void;
  onReload: () => void;
  onCancel: () => void;
}) {
  const titleId = React.useId();

  return (
    <ModalSheet labelledBy={titleId} onDismiss={onCancel}>
      <h2 id={titleId} className="ui-modal-title">
        {_("File Changed on Disk")}
      </h2>
      <p className="ui-modal-description">
        {_(
          "Another program changed this file. Overwrite it with your text, or reload it and drop your edits.",
        )}
      </p>
      <div className="ui-modal-actions">
        <Button type="button" variant="destructive" onClick={onReload}>
          {_("Reload")}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {_("Cancel")}
        </Button>
        <Button autoFocus type="button" onClick={onOverwrite}>
          {_("Overwrite")}
        </Button>
      </div>
    </ModalSheet>
  );
}
