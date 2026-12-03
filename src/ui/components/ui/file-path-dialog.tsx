import * as React from "react";
import { baseName, joinPath, parentPath, type Vfs, type VfsEntry } from "@/core/ports/vfs";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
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

/** Shared Open / Save As modal dialog backed by `Vfs.list` and `Vfs.stat`. */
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
      .catch(() => {
        if (cancelled) return;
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
      <DialogContent className="sm:max-w-md" showCloseButton>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center gap-1.5">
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
              <ArrowUpIcon className="size-3.5" />
            </Button>
            <div
              title={currentDir}
              className="min-w-0 flex-1 truncate rounded-ui-control border border-ui-separator bg-black/5 px-2.5 py-1 font-mono text-ui-small text-ui-label-secondary dark:bg-white/8"
            >
              {currentDir}
            </div>
          </div>

          <div
            role="listbox"
            aria-label={_("Folder contents")}
            className="h-52 overflow-y-auto rounded-ui-control border border-ui-separator bg-ui-content-bg p-1"
          >
            {loading ? (
              <div className="px-2 py-4 text-center text-ui-small text-ui-label-secondary">
                {_("Loading...")}
              </div>
            ) : entries.length === 0 ? (
              <div className="px-2 py-4 text-center text-ui-small text-ui-label-secondary">
                {_("Folder is Empty")}
              </div>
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
                    className={cn(
                      "flex w-full items-center gap-2 rounded-ui-control px-2 py-1 text-left text-ui-body text-ui-label transition-colors",
                      selected
                        ? "bg-ui-accent text-white"
                        : "hover-fill:bg-black/6 dark:hover-fill:bg-white/10",
                    )}
                  >
                    {entry.kind === "directory" ? (
                      <FolderIcon className="size-4 shrink-0 text-ui-accent" />
                    ) : (
                      <FileIcon className="size-4 shrink-0 opacity-75" />
                    )}
                    <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                  </button>
                );
              })
            )}
          </div>

          <form
            className="flex flex-col gap-1.5"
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
              <p role="alert" className="text-ui-small text-red-500">
                {error}
              </p>
            )}
            <DialogFooter className="mt-1">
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

