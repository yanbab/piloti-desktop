import { isSingleWindowApp } from "@/core/windows/single-window-apps";

/**
 * Whether a window with `tabCount` tabs shows its tab bar. The Browser always
 * does (the bar is its titlebar); Editor, Viewer, Terminal and Folders only
 * from two tabs on, otherwise their own header holds the window controls.
 * An app with a single window (`isSingleWindowApp`) never does.
 */
export const showsTabBarFor = (tabCount: number, appId?: string): boolean =>
  !isSingleWindowApp(appId) && (appId === undefined || appId === "browser" || tabCount > 1);
