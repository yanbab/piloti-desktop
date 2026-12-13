// Dark Mode per App — a window menu entry that forces an app dark.
//
// The choice is an app setting (`~/.config/piloti/apps/<app-id>.ini`,
// `color-scheme=dark`), so every window of the app follows it
// and it survives restarts. Toggled off, the app follows the desktop style.

export function activate(ctx) {
  const { apps, desktop } = ctx.piloti;
  const { windows } = desktop;
  const appOf = (windowId) => windows.get(windowId)?.appId;
  const isDark = (windowId) => {
    const appId = appOf(windowId);
    return Boolean(appId) && apps.getSetting(appId, "color-scheme") === "dark";
  };

  ctx.windows.addMenuItem({
    id: "toggle",
    label: "Toggle Dark Mode",
    checked: isDark,
    onSelect: (windowId) => {
      const appId = appOf(windowId);
      if (!appId) return;
      apps.setSetting(appId, "color-scheme", isDark(windowId) ? null : "dark");
    },
  });
}
