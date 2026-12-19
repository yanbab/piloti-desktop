// Dark Mode per App — a window menu entry that turns an app light or dark.
//
// The choice is an app setting (`~/.config/piloti/apps/<app-id>.ini`,
// `color-scheme=dark` or `light`), so every window of the app follows it and
// it survives restarts. Back to the desktop's style, it is removed: the app
// follows the desktop again.

export function activate(ctx) {
  const { apps, desktop, theme } = ctx.piloti;
  const { windows } = desktop;
  const appOf = (windowId) => windows.get(windowId)?.appId;
  const desktopScheme = () => (theme.current === "dark" ? "dark" : "light");
  const schemeOf = (appId) => {
    const own = apps.getSetting(appId, "color-scheme");
    return own === "dark" || own === "light" ? own : desktopScheme();
  };

  ctx.windows.addMenuItem({
    id: "toggle",
    label: "Dark Mode",
    checked: (windowId) => {
      const appId = appOf(windowId);
      return Boolean(appId) && schemeOf(appId) === "dark";
    },
    onSelect: (windowId) => {
      const appId = appOf(windowId);
      if (!appId) return;
      const next = schemeOf(appId) === "dark" ? "light" : "dark";
      apps.setSetting(appId, "color-scheme", next === desktopScheme() ? null : next);
    },
  });
}
