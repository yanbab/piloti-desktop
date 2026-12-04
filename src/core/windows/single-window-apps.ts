/**
 * Apps with one window and no tabs: a second window would show the same
 * thing, and a tab bar would only get in the way. Document apps (Editor,
 * Viewer), Folders, Terminal and the Browser take tabs and several windows.
 */
const SINGLE_WINDOW_APP_IDS: ReadonlySet<string> = new Set(["calculator", "app-store", "applications", "selfies", "monitor", "logs"]);

/** Whether `appId` keeps to one window: no tab bar, no "New Window", never a second instance. */
export const isSingleWindowApp = (appId: string | undefined): boolean =>
  appId !== undefined && SINGLE_WINDOW_APP_IDS.has(appId);
