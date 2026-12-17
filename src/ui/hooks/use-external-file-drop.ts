import { emitShellEvent } from "@/core/windows/shell-events";
import * as React from "react";
import { importFsFiles } from "@/platform/shared/fs-bridge";
import { recordCreated } from "@/platform/shared/fs-undo";
import { usePiloti } from "@/platform/shared/piloti";
import { carriesItems, dropEffectOf, readDraggedItems } from "@/ui/dnd/native-items";

/**
 * Files dragged in from outside the shell (browser demo, other programs) are
 * copied into the folder. Spread `handlers` on the folder's view. With
 * `onItems`, items dragged from another window (`native-items.ts`) that no
 * grid inside took (an empty folder, the list view) drop there too.
 */
export function useExternalFileDrop(
  dirPath: string,
  enabled: boolean,
  onImported?: () => void,
  onItems?: (paths: string[], copy: boolean, destPath: string, appNames?: string[]) => void,
) {
  const piloti = usePiloti();
  const [active, setActive] = React.useState(false);
  const handlers = {
    onDragEnter: (e: React.DragEvent) => {
      if (enabled && onItems && !e.defaultPrevented && carriesItems(e.dataTransfer)) e.preventDefault();
    },
    onDragOver: (e: React.DragEvent) => {
      if (enabled && onItems && !e.defaultPrevented && carriesItems(e.dataTransfer)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = dropEffectOf(e);
        return;
      }
      if (!enabled || !e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (!active) setActive(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (enabled && onItems && !e.defaultPrevented) {
        const dragged = readDraggedItems(e.dataTransfer);
        if (dragged) {
          e.preventDefault();
          const row = (e.target as Element).closest?.("[data-vfs-drop-path]");
          const destPath = row?.getAttribute("data-vfs-drop-path") || dirPath;
          onItems(dragged.paths, dropEffectOf(e) === "copy", destPath, dragged.appNames);
          return;
        }
      }
      if (!enabled || !e.dataTransfer?.files?.length) return;
      e.preventDefault();
      setActive(false);
      // Dropped on a folder inside the view (a tree row): copy into that one.
      const row = (e.target as Element).closest?.("[data-vfs-drop-path]");
      const destPath = row?.getAttribute("data-vfs-drop-path") || dirPath;
      // Spatial views place the new icons where they were dropped.
      emitShellEvent("piloti:desktop-drop-position", {
            destPath,
            names: Array.from(e.dataTransfer.files, (f) => f.name),
            clientX: e.clientX,
            clientY: e.clientY,
          });
      void importFsFiles(piloti, destPath, e.dataTransfer.files).then((created) => {
        recordCreated({ piloti }, created, "Create");
        onImported?.();
        emitShellEvent("piloti:folder-drop-anim", { path: destPath });
      });
    },
  };
  return { active, handlers };
}
