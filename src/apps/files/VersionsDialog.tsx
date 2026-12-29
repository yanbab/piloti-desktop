/** Earlier versions of a file or folder under /home (Btrfs snapshots): preview, restore a copy, or replace. */
import * as React from "react";
import { _ } from "@/core/util/i18n";
import { baseName } from "@/core/ports/vfs";
import { formatBytes } from "@/core/packages/apt-parse";
import { listHomeSnapshots, versionCopyName, versionsOf, type FileVersion } from "@/core/versions/snapshot-versions";
import { copyFsEntry } from "@/platform/shared/fs-bridge";
import { recordCreated, trashWithUndo } from "@/platform/shared/fs-undo";
import { usePiloti } from "@/platform/shared/piloti";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";

const dateLabel = (ms: number) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));

export function VersionsDialog({
  path,
  onOpen,
  onClose,
  onChanged,
}: {
  path: string;
  /** Opens a version, read-only, where it is. */
  onOpen: (versionPath: string) => void;
  onClose: () => void;
  /** Something was restored: the folder reloads. */
  onChanged: () => void;
}) {
  const piloti = usePiloti();
  const titleId = React.useId();
  const [versions, setVersions] = React.useState<FileVersion[] | null>(null);
  const name = baseName(path);
  const parent = path.slice(0, path.lastIndexOf("/")) || "/";

  React.useEffect(() => {
    let cancelled = false;
    void listHomeSnapshots(piloti.vfs)
      .then((snapshots) => versionsOf(piloti.vfs, path, snapshots))
      .then((found) => !cancelled && setVersions(found));
    return () => {
      cancelled = true;
    };
  }, [piloti, path]);

  const restoreCopy = async (version: FileVersion) => {
    const copyName = versionCopyName(name, dateLabel(version.modifiedMs), (n, d) => _("%s (version of %s)", n, d));
    const created = await copyFsEntry(piloti, version.path, parent, { name: copyName });
    if (created) recordCreated({ piloti }, [created], "Restore Version");
    onChanged();
    onClose();
  };

  // The current item goes to the Trash first (undoable), then the old version takes its name.
  const replaceCurrent = async (version: FileVersion) => {
    if (await piloti.vfs.stat(path).catch(() => null)) await trashWithUndo({ piloti }, [path]);
    const created = await copyFsEntry(piloti, version.path, parent, { name, conflict: "rename" });
    if (created) recordCreated({ piloti }, [created], "Restore Version");
    onChanged();
    onClose();
  };

  return (
    <ModalSheet labelledBy={titleId} onDismiss={onClose} dismissOnBackdrop size="md">
      <h2 id={titleId} className="ui-modal-title">
        {_("Previous Versions of \"%s\"", name)}
      </h2>
      <p className="ui-modal-description">
        {_("Piloti keeps earlier states of your files automatically. Restoring a copy changes nothing else.")}
      </p>
      <ul className="my-2 flex max-h-72 flex-col gap-1 overflow-auto" aria-live="polite">
        {versions && versions.length === 0 && <li className="text-sm opacity-70">{_("No earlier versions of this item.")}</li>}
        {versions?.map((v) => (
          <li key={v.snapshotId} className="flex items-center gap-2 px-2 py-1.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{dateLabel(v.modifiedMs)}</div>
              {v.size !== undefined && v.kind === "file" && <div className="text-xs opacity-70">{formatBytes(v.size)}</div>}
            </div>
            {v.kind === "file" && (
              <Button type="button" variant="ghost" onClick={() => onOpen(v.path)}>
                {_("Open")}
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={() => void restoreCopy(v)}>
              {_("Restore a Copy")}
            </Button>
            <Button type="button" variant="secondary" onClick={() => void replaceCurrent(v)}>
              {_("Replace Current")}
            </Button>
          </li>
        ))}
      </ul>
      <div className="ui-modal-actions">
        <Button autoFocus type="button" variant="secondary" onClick={onClose}>
          {_("Close")}
        </Button>
      </div>
    </ModalSheet>
  );
}
