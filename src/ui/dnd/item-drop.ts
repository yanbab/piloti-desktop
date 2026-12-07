/**
 * Dragging file and app items (icon grids, Folders' tree): what is under the
 * pointer, and the shell events that let the Dock, other views and windows
 * highlight and take the drop. Targets are found by data attributes, so a
 * view needs no registration.
 */
import { appLinkName } from "@/core/files/app-items";
import type { IconGridItem } from "@/core/files/desktop-icons";
import { WEB_VFS_TRASH } from "@/core/files/vfs-paths";

export type DropTarget =
  | { kind: "dock"; appId: string }
  | { kind: "sidebar-bookmarks" }
  | { kind: "vfs"; destPath: string }
  | { kind: "window"; windowId: string }
  /** An app module's view (`data-module-instance`): the module takes the drop. */
  | { kind: "module"; instance: string }
  | { kind: "blocked" }
  | null;

type HitElement = Pick<Element, "hasAttribute" | "getAttribute">;

/** Items dropped on a module's view (`residence:file-drop-module`), in its coordinates. */
export interface ModuleDropDetail {
  instance: string;
  paths: string[];
  x: number;
  y: number;
  copy: boolean;
  /** The paths are apps' `.desktop` files, to link to: the apps' names. */
  appNames?: string[];
}

/**
 * Items for bare paths (from an app on its own), as drop targets take them.
 * With `appNames`, the paths are apps' `.desktop` files (`dragPayload`).
 */
export const pathItems = (paths: readonly string[], appNames?: readonly string[]): IconGridItem[] =>
  paths.map((path, i) =>
    appNames
      ? { id: `app:file:${path}`, path, appFile: path, name: appNames[i] ?? "", kind: "desktop-entry", iconName: "sparkles" }
      : { id: path, path, name: path.slice(path.lastIndexOf("/") + 1), kind: "file", iconName: "folder" },
  );

/** What a drag of these items tells outside its window: their paths, or the apps to link to. */
export function dragPayload(items: readonly IconGridItem[]): { paths: string[]; appNames?: string[] } {
  const apps = items.filter((i) => i.appFile);
  if (apps.length > 0) return { paths: apps.map((i) => i.appFile!), appNames: apps.map((i) => i.name) };
  return { paths: items.filter((i) => !isVirtualAppItem(i)).map((i) => i.path) };
}

/** The first target among `hits`, topmost first. */
export function dropTargetAmong(
  hits: Iterable<HitElement>,
  draggedPaths: readonly string[],
  options?: { isDirectory?: boolean },
): DropTarget {
  for (const el of hits) {
    if (el.hasAttribute("data-drop-blocked")) return { kind: "blocked" };
    const appId = el.getAttribute("data-dock-app-id");
    if (appId) return { kind: "dock", appId };
    const destPath = el.getAttribute("data-vfs-drop-path");
    if (destPath) {
      // Directories dragged onto a docked folder dock beside it instead of moving into it.
      if (options?.isDirectory && el.hasAttribute("data-dock-folder-path")) {
        continue;
      }
      const isSelfOrChild = draggedPaths.some(
        (src) => src === destPath || destPath.startsWith(`${src}/`),
      );
      if (!isSelfOrChild) return { kind: "vfs", destPath };
    }
    if (el.hasAttribute("data-sidebar-bookmarks")) return { kind: "sidebar-bookmarks" };
    const instance = el.getAttribute("data-module-instance");
    if (instance) return { kind: "module", instance };
    const windowId = el.getAttribute("data-drop-window-id");
    if (windowId) return { kind: "window", windowId };
    if (el.getAttribute("data-slot") === "window") return { kind: "blocked" };
  }
  return null;
}

export function resolveTopDropTarget(
  clientX: number,
  clientY: number,
  draggedPaths: readonly string[],
  options?: { isDirectory?: boolean },
): DropTarget {
  if (typeof document === "undefined") return null;
  return dropTargetAmong(document.elementsFromPoint(clientX, clientY), draggedPaths, options);
}

/** An entry of the Applications view: never moved or copied, only pinned or linked to. */
export const isVirtualAppItem = (item: Pick<IconGridItem, "id">): boolean =>
  item.id.startsWith("app:");

/** Whether every item already is a direct child of `dir`. */
export const allInFolder = (items: readonly Pick<IconGridItem, "path">[], dir: string): boolean =>
  items.every(
    (d) => d.path.startsWith(`${dir}/`) && !d.path.slice(dir.length + 1).includes("/"),
  );

/** Tells the Dock and other views where the items being dragged are. */
export function broadcastItemDrag(
  primary: IconGridItem,
  items: readonly IconGridItem[],
  clientX: number,
  clientY: number,
): void {
  window.dispatchEvent(
    new CustomEvent("residence:file-drag", {
      detail: { active: true, item: primary, items, clientX, clientY },
    }),
  );
}

export function endItemDragBroadcast(): void {
  window.dispatchEvent(new CustomEvent("residence:file-drag", { detail: { active: false } }));
}

/**
 * Sends a drop where it belongs.
 * - `external`: someone took the items.
 * - `same-dir`: they are already in the target folder.
 * - `none`: nothing under the pointer.
 * - `blocked`: the target refuses them.
 */
export function routeItemDrop(
  primary: IconGridItem,
  items: readonly IconGridItem[],
  point: { x: number; y: number; copy: boolean },
  options: {
    currentDirPath?: string;
    onDropItems?: (items: IconGridItem[], destPath: string, opts?: { copy?: boolean }) => void;
    onDropItem?: (item: IconGridItem, clientX: number, clientY: number) => void;
  },
): "external" | "same-dir" | "none" | "blocked" {
  const target = resolveTopDropTarget(
    point.x,
    point.y,
    items.map((d) => d.path),
    { isDirectory: items.length > 0 && items.every((d) => d.kind === "directory") },
  );
  if (!target) return "none";
  if (target.kind === "blocked") return "blocked";
  if (target.kind === "dock") {
    window.dispatchEvent(
      new CustomEvent("residence:file-drop-dock", {
        detail: { appId: target.appId, item: primary, items, clientX: point.x, clientY: point.y },
      }),
    );
    return "external";
  }
  if (target.kind === "sidebar-bookmarks") {
    const dirs = items.filter((i) => i.kind === "directory" && i.path.startsWith("/"));
    if (dirs.length === 0) return "blocked";
    window.dispatchEvent(
      new CustomEvent("piloti:sidebar-bookmark-drop", {
        detail: { paths: dirs.map((d) => d.path), clientX: point.x, clientY: point.y },
      }),
    );
    return "external";
  }
  // Past the Dock, an app is only linked to: in a folder, or by a module's Folders.
  if (
    isVirtualAppItem(primary) &&
    !(primary.appFile && (target.kind === "module" || (target.kind === "vfs" && target.destPath !== WEB_VFS_TRASH)))
  ) {
    return "blocked";
  }
  if (target.kind === "module") {
    const view = document.querySelector(`[data-module-instance="${CSS.escape(target.instance)}"]`);
    const rect = view?.getBoundingClientRect();
    if (!rect) return "none";
    window.dispatchEvent(
      new CustomEvent<ModuleDropDetail>("residence:file-drop-module", {
        detail: {
          instance: target.instance,
          ...dragPayload(items),
          x: point.x - rect.left,
          y: point.y - rect.top,
          copy: point.copy,
        },
      }),
    );
    return "external";
  }
  if (target.kind === "window") {
    window.dispatchEvent(
      new CustomEvent("residence:file-drop-window", {
        detail: { windowId: target.windowId, item: primary, items, copy: point.copy },
      }),
    );
    return "external";
  }
  const { destPath } = target;
  if (options.currentDirPath === destPath || allInFolder(items, destPath)) {
    return "same-dir";
  }
  if (!options.onDropItems && !options.onDropItem) return "blocked";
  window.dispatchEvent(
    new CustomEvent("residence:desktop-drop-position", {
      detail: {
        destPath,
        names: items.map((d) => (d.appFile ? appLinkName(d.name) : d.name)),
        clientX: point.x,
        clientY: point.y,
      },
    }),
  );
  if (options.onDropItems) options.onDropItems([...items], destPath, { copy: point.copy });
  else options.onDropItem?.(primary, point.x, point.y);
  window.dispatchEvent(
    new CustomEvent("piloti:folder-drop-anim", { detail: { path: destPath } }),
  );
  return "external";
}
