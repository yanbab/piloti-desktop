import * as React from "react";
import { baseName, joinPath, parentPath, type Vfs, type VfsEntry } from "@/core/ports/vfs";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/ui/components/ui/dialog";
import { Input } from "@/ui/components/ui/input";
import { ArrowUpIcon, FileIcon, FolderIcon } from "@/ui/components/ui/symbols";

export interface FilePathDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "open" | "save";
  vfs: Vfs;
  initialPath: string;
  title: string;
  confirmLabel: string;
  filter?: (name: string) => boolean;
  onConfirm: (path: string) => Promise<boolean | void> | boolean | void;
}

const NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * Shared Open / Save As modal dialog backed by `Vfs.list` and `Vfs.stat`.
 * Styled via `styles/components/file-path-dialog.css`.
 */
export function FilePathDialog({
  open,
  onOpenChange,
  mode,
  vfs,
  initialPath,
  title,
  confirmLabel,
  filter,
  onConfirm,
}: FilePathDialogProps) {
  const [currentDir, setCurrentDir] = React.useState(() => parentPath(initialPath) || "/");
  const [fileName, setFileName] = React.useState(() =>
    mode === "save" ? baseName(initialPath) : "",
  );
  const [entries, setEntries] = React.useState<VfsEntry[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError(null);
    const fallbackDir = parentPath(initialPath) || "/";
    setCurrentDir(fallbackDir);
    setFileName(mode === "save" ? baseName(initialPath) : "");

    if (mode === "open") {
      void vfs
        .stat(initialPath)
        .then((st) => {
          if (cancelled) return;
          if (st?.kind === "directory") {
            setCurrentDir(initialPath);
            setFileName("");
          }
        })
        .catch(() => undefined);
    }

    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      if (mode === "save") {
        const dot = el.value.lastIndexOf(".");
        el.setSelectionRange(0, dot > 0 ? dot : el.value.length);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, initialPath, mode, vfs]);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void vfs
      .list(currentDir)
      .then((listed) => {
        if (cancelled) return;
        const filtered = (listed ?? []).filter(
          (entry) => entry.kind === "directory" || !filter || filter(entry.name),
        );
        filtered.sort((a, b) => {
          if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
          return NAME_COLLATOR.compare(a.name, b.name);
        });
        setEntries(filtered);
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("[Piloti] folder not listed", currentDir, error);
        setError(_("Cannot open folder"));
        setEntries([]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, currentDir, vfs, filter]);

  const submitPath = React.useCallback(
    async (explicitTarget?: string) => {
      const raw = (explicitTarget ?? fileName).trim();
      if (!raw || submitting) return;
      const target = raw.startsWith("/") ? raw : joinPath(currentDir, raw);
      setError(null);
      setSubmitting(true);
      try {
        if (mode === "open") {
          const st = await vfs.stat(target);
          if (!st) {
            setError(_("File not found."));
            return;
          }
          if (st.kind === "directory") {
            setCurrentDir(target);
            setFileName("");
            return;
          }
        }
        const ok = await onConfirm(target);
        if (ok !== false) onOpenChange(false);
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : _("Operation failed."));
      } finally {
        setSubmitting(false);
      }
    },
    [currentDir, fileName, mode, onConfirm, onOpenChange, submitting, vfs],
  );

  const upDir = parentPath(currentDir);
  const canGoUp = upDir !== currentDir;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="ui-file-dialog-content" showCloseButton>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="ui-file-dialog-body">
          <div className="ui-file-dialog-path-row">
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label={_("Parent Folder")}
              title={_("Parent Folder")}
              disabled={!canGoUp}
              onClick={() => {
                setError(null);
                setCurrentDir(upDir);
              }}
            >
              <ArrowUpIcon />
            </Button>
            <div title={currentDir} className="ui-file-dialog-path">
              {currentDir}
            </div>
          </div>

          <div
            role="listbox"
            aria-label={_("Folder contents")}
            className="ui-file-dialog-list"
          >
            {loading ? (
              <div className="ui-file-dialog-empty">{_("Loading...")}</div>
            ) : entries.length === 0 ? (
              <div className="ui-file-dialog-empty">{_("Folder is Empty")}</div>
            ) : (
              entries.map((entry) => {
                const selected = entry.kind === "file" && fileName === entry.name;
                return (
                  <button
                    key={entry.path}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setError(null);
                      if (entry.kind === "directory") {
                        setCurrentDir(entry.path);
                      } else {
                        setFileName(entry.name);
                      }
                    }}
                    onDoubleClick={() => {
                      if (entry.kind === "file" && mode === "open") {
                        void submitPath(entry.path);
                      }
                    }}
                    className="ui-file-dialog-item"
                  >
                    {entry.kind === "directory" ? (
                      <FolderIcon className="ui-file-dialog-item-icon" data-kind="directory" />
                    ) : (
                      <FileIcon className="ui-file-dialog-item-icon" />
                    )}
                    <span className="ui-file-dialog-item-name">{entry.name}</span>
                  </button>
                );
              })
            )}
          </div>

          <form
            className="ui-file-dialog-form"
            onSubmit={(e) => {
              e.preventDefault();
              void submitPath();
            }}
          >
            <Input
              ref={inputRef}
              type="text"
              aria-label={_("File Name")}
              placeholder={_("File Name")}
              value={fileName}
              onChange={(e) => {
                setError(null);
                setFileName(e.target.value);
              }}
            />
            {error && (
              <p role="alert" className="ui-file-dialog-error">
                {error}
              </p>
            )}
            <DialogFooter className="ui-file-dialog-footer">
              <Button
                type="button"
                variant="secondary"
                onClick={() => onOpenChange(false)}
              >
                {_("Cancel")}
              </Button>
              <Button
                type="submit"
                disabled={!fileName.trim() || submitting}
              >
                {confirmLabel}
              </Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
