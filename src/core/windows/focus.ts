/** Which window takes the keyboard. */
import type { DesktopWindowInstance } from "@/core/windows/types";

type Stacked = Pick<DesktopWindowInstance, "id" | "minimized" | "pinned" | "workspace" | "zIndex">;

/** On screen when `workspace` is: not minimized, and there or pinned to all. */
export const isShown = (window: Stacked, workspace: number): boolean =>
  !window.minimized && (Boolean(window.pinned) || window.workspace === workspace);

export function topWindow<T extends Stacked>(windows: readonly T[], workspace: number): T | undefined {
  return windows.filter((w) => isShown(w, workspace)).sort((a, b) => b.zIndex - a.zIndex)[0];
}

/** Who has the focus once the windows changed: a closed or minimized one hands it over. */
export function focusAfterChange(focused: string | null, windows: readonly Stacked[], workspace: number): string | null {
  if (!focused || windows.some((w) => w.id === focused && !w.minimized)) return focused;
  return topWindow(windows, workspace)?.id ?? null;
}

/** After a workspace switch: keep the focus, give it to the top window, or drop it. */
export function focusOnWorkspace(
  focused: string | null,
  windows: readonly Stacked[],
  workspace: number,
): { kind: "keep" } | { kind: "focus"; id: string } | { kind: "clear" } {
  if (windows.some((w) => w.id === focused && isShown(w, workspace))) return { kind: "keep" };
  const top = topWindow(windows, workspace);
  return top ? { kind: "focus", id: top.id } : { kind: "clear" };
}

/**
 * Whether a view that has just drawn may (re)take the keyboard: it, its window
 * or nothing holds it in the shell, not a field or a menu elsewhere.
 */
export function mayTakeKeyboard<T>(
  active: (T & { contains(node: T): boolean }) | null,
  view: T,
  body: T,
): boolean {
  return !active || active === body || active.contains(view);
}

/** The toplevel a surface (popup, submenu) belongs to. */
export function rootSurface(surfaces: readonly { appId: string; parent?: string }[], appId: string): string {
  const byId = new Map(surfaces.map((s) => [s.appId, s]));
  const seen = new Set<string>();
  let current = byId.get(appId);
  while (current?.parent !== undefined && !seen.has(current.appId)) {
    seen.add(current.appId);
    current = byId.get(current.parent);
  }
  return current?.appId ?? appId;
}
