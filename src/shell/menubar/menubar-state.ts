/** The part of the window manager the menu bar draws from. */
import type { WindowsContextValue } from "@/ui/context/WindowsContext";
import { selectionEqual } from "@/ui/context/windows/window-manager-store";

export function selectMenuBarState(wm: WindowsContextValue) {
  const fw = wm.focusedWindow;
  return {
    activeAppDef: wm.activeAppDef,
    windows: wm.windows.map((w) => ({
      id: w.id,
      appId: w.appId,
      title: w.title,
      minimized: w.minimized,
      workspace: w.workspace,
    })),
    focusedWindow: fw
      ? {
        id: fw.id,
        appId: fw.appId,
        title: fw.title,
        maximized: fw.maximized,
        alwaysOnTop: fw.alwaysOnTop,
        pinned: fw.pinned,
        tabCount: fw.browserTabs?.length ?? (fw.browserWindowId ? 1 : 0),
        browserWindowId: fw.browserWindowId,
        browserUrl: fw.browserUrl,
        iconUrl: fw.iconUrl,
        waylandAppId: fw.waylandAppId,
      }
      : undefined,
    focusedWindowId: wm.focusedWindowId,
    overviewOpen: wm.overviewOpen,
  };
}

type MenuBarState = ReturnType<typeof selectMenuBarState>;
export type MenuBarWindow = NonNullable<MenuBarState["focusedWindow"]>;

/** `activeAppDef` is rebuilt with fresh arrays on window changes; compare it by content. */
export function menuBarStateEqual(a: MenuBarState, b: MenuBarState): boolean {
  if (a.activeAppDef !== b.activeAppDef) {
    if (
      a.activeAppDef.id !== b.activeAppDef.id ||
      a.activeAppDef.name !== b.activeAppDef.name ||
      a.activeAppDef.shortName !== b.activeAppDef.shortName ||
      !selectionEqual(a.activeAppDef.menus, b.activeAppDef.menus)
    ) {
      return false;
    }
  }
  return selectionEqual(
    { ...a, activeAppDef: null },
    { ...b, activeAppDef: null },
  );
}
