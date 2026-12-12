/**
 * The shortcuts that work anywhere on the desktop, as Settings lists them.
 * `ui/context/windows/useGlobalShortcuts.ts` carries them out.
 */
export const GLOBAL_SHORTCUTS: readonly { title: string; items: readonly (readonly [label: string, ...keys: string[]])[] }[] = [
  {
    title: "Launcher and switchers",
    items: [
      ["Open the launcher", "Super"],
      ["Search menus", "Meta+K"],
      ["Switch windows", "Alt+Tab"],
      ["Cycle app windows", "Alt+`"],
      ["Reopen closed window", "Alt+Shift+T"],
      ["Switch windows backwards", "Alt+Shift+Tab"],
      ["Switch windows of the same app", "Alt+`"],
      ["Overview", "Meta+Up", "F3"],
    ],
  },
  {
    title: "Window actions",
    items: [
      ["Close window", "Alt+W", "Alt+F4"],
      ["Minimize", "Alt+M"],
      ["Maximize", "Alt+F"],
      ["Full screen", "F11"],
      ["Tile left", "Alt+["],
      ["Tile right", "Alt+]"],
    ],
  },
  {
    title: "Workspaces",
    items: [
      ["Previous workspace", "Meta+Left"],
      ["Next workspace", "Meta+Right"],
      ["Go to workspace 1 to 9", "Meta+1…9"],
      ["Move window to previous workspace", "Meta+Shift+Left"],
      ["Move window to next workspace", "Meta+Shift+Right"],
    ],
  },
  {
    title: "Desktop",
    items: [
      ["New terminal", "Meta+Return"],
      ["Settings", "Alt+,"],
      ["Control panel", "Alt+N"],
      ["Screenshot", "Print"],
      ["Clipboard history", "Meta+Shift+V"],
      ["Lock screen", "Meta+L"],
    ],
  },
];
