import * as React from "react";
import {
  copyFsEntry,
  detectFsConflicts,
  removeFsFile,
  reportFsError,
  trashFsEntry,
  type FsConflictPolicy,
} from "@/platform/shared/fs-bridge";
import {
  linkAppsWithUndo,
  moveWithUndo,
  recordCreated,
  renameWithUndo,
  trashWithUndo,
} from "@/platform/shared/fs-undo";
import { usePiloti } from "@/platform/shared/piloti";
import { _ } from "@/core/util/i18n";
import { refreshVfsClipboard, setVfsClipboard } from "@/core/files/vfs-clipboard";
import { WEB_VFS_TRASH } from "@/core/files/vfs-paths";
import { parentPath } from "@/core/ports/vfs";
import { topmostItems } from "@/core/files/folder-tree";

type Target = { id: string; path: string; name?: string; appFile?: string };

export interface PendingFileConflict {
  conflictNames: string[];
  action: "copy" | "move";
  run: (policy: FsConflictPolicy) => void;
}

/**
 * File operations of a folder view: drop (move, copy, trash), paste,
 * duplicate, link, rename. Shared by Folders and the desktop.
 */
export function useFolderOps({
  dirPath,
  reload,
  setSelectedIds,
  isTrash = false,
  readOnly = false,
}: {
  dirPath: string;
  reload: () => void;
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  /** Trashing from the Trash is permanent. */
  isTrash?: boolean;
  /** Trash and virtual views: nothing can be pasted or created here. */
  readOnly?: boolean;
}) {
  const piloti = usePiloti();
  const [pendingConflict, setPendingConflict] = React.useState<PendingFileConflict | null>(null);

  const actions = React.useMemo(() => {
    const ctx = { piloti };
    const select = (paths: string[]) => {
      if (paths.length > 0) setSelectedIds(paths);
    };
    const deselect = (ids: Set<string>) =>
      setSelectedIds((prev) => prev.filter((id) => !ids.has(id)));

    const copyAll = async (
      list: readonly Target[],
      destPath: string,
      label: string,
      options: (target: Target) => { name?: string; symlink?: boolean; conflict?: FsConflictPolicy } = () => ({}),
      /** Each copy next to its source: the tree shows subfolders' items. */
      beside = false,
    ) => {
      const created: string[] = [];
      for (const target of topmostItems(list)) {
        const into = beside ? parentPath(target.path) : destPath;
        if (into === target.path || into.startsWith(`${target.path}/`)) continue;
        const path = await copyFsEntry(piloti, target.path, into, options(target));
        if (path) created.push(path);
      }
      recordCreated(ctx, created, label);
      reload();
      return created;
    };

    const runWithConflictCheck = (
      action: "copy" | "move",
      paths: readonly string[],
      destPath: string,
      execute: (policy: FsConflictPolicy) => void,
    ) => {
      void detectFsConflicts(piloti, paths, destPath).then((conflictNames) => {
        if (conflictNames.length === 0) {
          execute("rename");
          return;
        }
        setPendingConflict({ conflictNames, action, run: execute });
      });
    };

    const trashItems = (selection: readonly Target[]) => {
      // A folder takes its contents with it.
      const list = topmostItems(selection);
      if (list.length === 0) return;
      if (isTrash) {
        // Nothing to undo.
        void Promise.all(list.map((target) => trashFsEntry(piloti, target.path))).then(reload);
      } else {
        void trashWithUndo(ctx, list.map((t) => t.path)).then(reload);
      }
      deselect(new Set(selection.map((t) => t.id)));
    };

    const permanentDeleteItems = (selection: readonly Target[]) => {
      const list = topmostItems(selection);
      if (list.length === 0) return;
      void Promise.all(
        list.map((target) =>
          isTrash
            ? trashFsEntry(piloti, target.path)
            : removeFsFile(piloti, target.path).catch((error) =>
              reportFsError("delete", target.path, error),
            ),
        ),
      ).finally(reload);
      deselect(new Set(selection.map((t) => t.id)));
    };

    return {
      trashItems,
      permanentDeleteItems,

      dropItems(list: readonly Target[], destPath: string, opts?: { copy?: boolean }) {
        // Apps (the Applications view) leave a link; their `.desktop` file stays.
        const apps = list.flatMap((i) => (i.appFile ? [{ appFile: i.appFile, name: i.name ?? "" }] : []));
        if (apps.length > 0) {
          if (destPath !== WEB_VFS_TRASH) void linkAppsWithUndo(ctx, apps, destPath).then(reload);
          return;
        }
        if (destPath === WEB_VFS_TRASH) {
          trashItems(list);
          return;
        }
        if (opts?.copy) {
          const top = topmostItems(list);
          if (top.length === 0) return;
          runWithConflictCheck(
            "copy",
            top.map((i) => i.path),
            destPath,
            (conflict) => {
              void copyAll(top, destPath, "Copy", () => ({ conflict }));
            },
          );
          return;
        }
        const moving = topmostItems(list).filter(
          (item) =>
            item.path !== destPath &&
            parentPath(item.path) !== destPath &&
            !destPath.startsWith(`${item.path}/`),
        );
        if (moving.length === 0) return;
        runWithConflictCheck(
          "move",
          moving.map((i) => i.path),
          destPath,
          (conflict) => {
            void moveWithUndo(ctx, moving.map((i) => i.path), destPath, { conflict }).then(reload);
            deselect(new Set(moving.map((i) => i.id)));
          },
        );
      },

      async pasteClipboard() {
        const clip = await refreshVfsClipboard();
        if (!clip || clip.paths.length === 0 || readOnly) return;
        const paths = topmostItems(clip.paths.map((path) => ({ path }))).map((i) => i.path);
        if (paths.length === 0) return;
        if (clip.mode === "cut") {
          runWithConflictCheck("move", paths, dirPath, (conflict) => {
            void moveWithUndo(ctx, paths, dirPath, { conflict }).then(reload);
            setVfsClipboard(null);
          });
          return;
        }
        runWithConflictCheck("copy", paths, dirPath, (conflict) => {
          void copyAll(
            paths.map((path) => ({ id: path, path })),
            dirPath,
            "Paste",
            () => ({ conflict }),
          );
        });
      },

      duplicateItems(list: readonly Target[]) {
        if (readOnly) return;
        void copyAll(list, dirPath, "Duplicate", (target) => {
          const base = target.path.split("/").filter(Boolean).pop() ?? "item";
          const dot = base.lastIndexOf(".");
          return {
            name: dot > 0 ? `${base.slice(0, dot)} Copy${base.slice(dot)}` : `${base} Copy`,
          };
        }, true).then(select);
      },

      makeLinks(list: readonly Target[]) {
        void copyAll(list, dirPath, "Make Link", (target) => ({
          symlink: true,
          name: _("Link to {name}").replace("{name}", target.name ?? ""),
        }), true).then(select);
      },

      /** Resolves to the new path, or null when nothing was renamed. */
      async renameItem(item: Target, rawName: string): Promise<string | null> {
        const name = rawName.trim().replace(/[/\\]/g, "");
        const oldName = item.path.split("/").pop();
        if (!name || name === oldName) return null;
        const renamed = await renameWithUndo(ctx, item.path, name);
        if (renamed) {
          reload();
          setSelectedIds([renamed]);
        }
        return renamed;
      },
    };
  }, [dirPath, isTrash, piloti, readOnly, reload, setSelectedIds]);

  const resolveConflict = React.useCallback((policy: FsConflictPolicy) => {
    setPendingConflict((current) => {
      if (current) {
        queueMicrotask(() => current.run(policy));
      }
      return null;
    });
  }, []);

  const cancelConflict = React.useCallback(() => {
    setPendingConflict(null);
  }, []);

  return React.useMemo(
    () => ({
      ...actions,
      pendingConflict,
      resolveConflict,
      cancelConflict,
    }),
    [actions, cancelConflict, pendingConflict, resolveConflict],
  );
}
