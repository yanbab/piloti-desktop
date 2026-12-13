/** The "Actions" of the Launcher: what the desktop can do, found by name. */
import type { DesktopSettings } from "@/core/config/desktop-settings";
import type { LauncherHost, LauncherIcon, LauncherItem, LauncherLayout, LauncherSymbol, LauncherWindow } from "@/core/launcher/items";
import { filterAndSort, scoreMatch } from "@/core/launcher/search";
import { _ } from "@/core/util/i18n";

export interface LauncherActionsInput {
  /** As typed: "save Work" names the layout to save. */
  query: string;
  tokens: readonly string[];
  settings: Pick<DesktopSettings, "doNotDisturb" | "muted" | "nightLight" | "themeMode">;
  windows: readonly LauncherWindow[];
  focusedWindowId: string | null;
  layouts: readonly LauncherLayout[];
}

/** The name in "save Work", `""` without one. */
function typedLayoutName(query: string): string {
  const typed = query.trim();
  return typed.toLowerCase().startsWith("save ") ? typed.slice(5).trim() : "";
}

export function launcherActions(input: LauncherActionsInput, host: LauncherHost): LauncherItem[] {
  const { tokens, settings, windows, focusedWindowId: focused, layouts } = input;

  const action = (id: string, score: number, label: string, symbol: LauncherSymbol, run: () => void, hint?: string) => ({
    value: `act:${id}`,
    score,
    icon: { symbol } satisfies LauncherIcon,
    label,
    hint,
    run,
  });
  /** Written in English, shown and found in the user's language too. */
  const translated = (id: string, name: string, keywords: string, symbol: LauncherSymbol, run: () => void) =>
    action(id, Math.max(scoreMatch(tokens, name, keywords), scoreMatch(tokens, _(name))), _(name), symbol, run);
  /** The same, its English words counting as keywords. */
  const byKeywords = (id: string, name: string, keywords: string, symbol: LauncherSymbol, run: () => void) =>
    action(id, scoreMatch(tokens, _(name), `${name} ${keywords}`), _(name), symbol, run);

  const dark = settings.themeMode === "dark";
  const layoutName = typedLayoutName(input.query);
  const saveLabel = layoutName ? _("Save Workspace Layout “%s”", layoutName) : _("Save Current Workspace Layout");

  return filterAndSort([
    translated("screenshot", "Take Interactive Screenshot", "capture area window", "camera", () => host.takeScreenshot()),
    translated("record", "Record Screen", "video screencast", "video", () => host.startScreenRecording()),
    translated(
      "appearance",
      `Switch to ${dark ? "Light" : "Dark"} Appearance`,
      "toggle theme dark light mode",
      dark ? "appearance-light" : "appearance-dark",
      () => host.updateSettings({ themeMode: dark ? "light" : "dark" }),
    ),
    translated("alt-tab", "Open Window Switcher", "switch windows alt tab", "layers", () => host.openAltTab()),
    ...(focused
      ? [
          translated("tile-left", "Tile Focused Window to Left Half", "snap", "columns", () => host.tileWindow(focused, "left")),
          translated("tile-right", "Tile Focused Window to Right Half", "snap", "columns", () => host.tileWindow(focused, "right")),
          translated("maximize", "Toggle Maximize Focused Window", "zoom fullscreen", "maximize", () =>
            host.toggleMaximizeWindow(focused),
          ),
        ]
      : []),
    translated("wallpaper", "Change Desktop Wallpaper", "background", "palette", () =>
      host.launchApp("settings", { payload: "wallpaper" }),
    ),
    translated("dock", "Configure Dock & Menu Bar", "magnification size", "settings", () =>
      host.launchApp("settings", { payload: "dock" }),
    ),
    translated(
      "mute",
      settings.muted ? "Unmute System Audio" : "Mute System Audio",
      "sound volume",
      settings.muted ? "volume" : "volume-off",
      () => host.updateSettings({ muted: !settings.muted }),
    ),
    translated("notify", "Send Test Notification", "toast", "bell", () =>
      host.notify(
        _("Test Notification Dispatched"),
        _("Notifications appear as banners and in Control panel history."),
      ),
    ),
    action(
      "save-snapshot",
      Math.max(
        scoreMatch(tokens, "Save Current Workspace Layout", "snapshot profile save layout workspace"),
        scoreMatch(tokens, saveLabel),
      ),
      saveLabel,
      "layout",
      () =>
        host.saveLayout(
          layoutName || _("Layout %d", layouts.length + 1),
          windows
            .filter((w) => !w.minimized)
            .map((w) => ({ appId: w.appId, payload: w.payload, browserUrl: w.browserUrl, title: w.title })),
        ),
    ),
    ...layouts.map((layout) => {
      const label = _("Restore Layout: %s", layout.name);
      return action(
        `restore-snapshot:${layout.id}`,
        Math.max(
          scoreMatch(tokens, `Restore Layout: ${layout.name}`, "snapshot profile restore layout workspace"),
          scoreMatch(tokens, label),
        ),
        label,
        "layout",
        () => {
          for (const w of layout.windows) {
            if (w.browserUrl) host.openWebUrl(w.browserUrl, { asApp: true, title: w.title });
            else host.launchApp(w.appId, { payload: w.payload, forceNew: true });
          }
        },
        _("Windows: %d", layout.windows.length),
      );
    }),
    translated("lock", "Lock Session", "lock screen security", "lock", () => host.lockSession()),
    byKeywords("overview", "Show Overview", "windows workspaces expose", "layers", () => host.toggleOverview()),
    byKeywords(
      "dnd",
      settings.doNotDisturb ? "Turn Off Do Not Disturb" : "Turn On Do Not Disturb",
      "notifications silence",
      "bell",
      () => host.updateSettings({ doNotDisturb: !settings.doNotDisturb }),
    ),
    byKeywords(
      "night-light",
      settings.nightLight ? "Turn Off Night Light" : "Turn On Night Light",
      "warm colors eyes",
      "appearance-dark",
      () => host.updateSettings({ nightLight: !settings.nightLight }),
    ),
    byKeywords("terminal", "New Terminal", "shell console", "terminal", () => host.launchApp("terminal", { forceNew: true })),
    byKeywords("clipboard", "Clipboard History", "copy paste copied", "clipboard", () => host.openClipboardHistory()),
    byKeywords("logs", "Open Logs", "journal boot errors", "file", () => host.launchApp("logs")),
    ...(focused
      ? [
          byKeywords("minimize", "Minimize Focused Window", "hide", "maximize", () => host.toggleMinimizeWindow(focused)),
          byKeywords("fullscreen", "Full Screen Focused Window", "", "maximize", () => host.toggleFullscreenWindow(focused)),
          byKeywords("close", "Close Focused Window", "quit", "maximize", () => host.closeWindow(focused)),
        ]
      : []),
  ]);
}
