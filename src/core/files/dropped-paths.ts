/**
 * Items dropped on the window of an app that runs on its own (a module, the
 * demo's iframe): the shell passes them on as a menu action, as it passes a
 * file to open (`piloti:open-path:<path>`).
 */
const PREFIX = "piloti:drop-paths:";

/**
 * `dest`: the folder they go to; the window's own folder when unset.
 * `appNames`: the paths are apps' `.desktop` files, to link to under these names.
 */
export function droppedPathsAction(
  paths: readonly string[],
  copy: boolean,
  dest?: string,
  appNames?: readonly string[],
): string {
  return `${PREFIX}${JSON.stringify({ paths, copy, ...(dest ? { dest } : null), ...(appNames ? { appNames } : null) })}`;
}

export function parseDroppedPaths(
  actionId: string,
): { paths: string[]; copy: boolean; dest?: string; appNames?: string[] } | null {
  if (!actionId.startsWith(PREFIX)) return null;
  try {
    const value = JSON.parse(actionId.slice(PREFIX.length)) as Partial<Record<"paths" | "copy" | "dest" | "appNames", unknown>>;
    const kept = (Array.isArray(value.paths) ? value.paths : []).flatMap((p, i) =>
      typeof p === "string" && p.startsWith("/") ? [{ path: p, i }] : [],
    );
    const paths = kept.map(({ path }) => path);
    const names = value.appNames;
    const appNames = Array.isArray(names) ? kept.map(({ i }) => String(names[i] ?? "")) : undefined;
    const dest = typeof value.dest === "string" && value.dest.startsWith("/") ? value.dest : undefined;
    return paths.length > 0
      ? { paths, copy: value.copy === true, ...(dest ? { dest } : null), ...(appNames ? { appNames } : null) }
      : null;
  } catch {
    return null;
  }
}

/** Items dropped on a module's view (`piloti:file-drop-module`), in its coordinates. */
export interface ModuleDropDetail {
  instance: string;
  paths: string[];
  x: number;
  y: number;
  copy: boolean;
  /** The paths are apps' `.desktop` files, to link to: the apps' names. */
  appNames?: string[];
}

/** What the shell says when items are dropped on a window (`piloti:file-drop-window`). */
export interface FileDropWindowDetail {
  windowId: string;
  item?: { path?: string };
  items?: readonly { path?: string }[];
  copy?: boolean;
}

/** The actions an app on its own gets for a drop: the items, then the first to open. */
export function droppedActions(detail: FileDropWindowDetail): string[] {
  const paths = (detail.items ?? [detail.item]).flatMap((i) => (i?.path ? [i.path] : []));
  if (paths.length === 0) return [];
  return [droppedPathsAction(paths, detail.copy === true), `piloti:open-path:${paths[0]}`];
}
