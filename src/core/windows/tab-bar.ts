import { isSingleWindowApp } from "@/core/windows/single-window-apps";

/**
 * The tab bar of a window shows even with a single tab: it is the window's
 * titlebar, and the window moves by its tab. Set to `false` to show it only
 * from two tabs on.
 */
export const ALWAYS_SHOW_TAB_BAR = true;

/**
 * Whether a window with `tabCount` tabs shows its tab bar. An app with a
 * single window (`isSingleWindowApp`) never does.
 */
export const showsTabBarFor = (tabCount: number, appId?: string): boolean =>
  !isSingleWindowApp(appId) && (ALWAYS_SHOW_TAB_BAR || tabCount > 1);
