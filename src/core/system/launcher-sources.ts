/** What the launcher searches besides apps and folders; Settings ▸ Menubar switches each off. */
export const LAUNCHER_SOURCES = [
  { id: "settings", label: "Settings panels" },
  { id: "recent-files", label: "Recent files" },
  { id: "files", label: "Files in your home folder" },
  { id: "actions", label: "Actions" },
  { id: "pages", label: "Bookmarks and history" },
  { id: "calculator", label: "Calculator" },
  { id: "commands", label: "Terminal commands" },
  { id: "web", label: "Web search" },
] as const;

export type LauncherSourceId = (typeof LAUNCHER_SOURCES)[number]["id"];

/** The Settings panels the launcher can open (`launchApp("settings", { payload: id })`). */
export const LAUNCHER_SETTINGS_PANES: readonly { id: string; label: string; keywords: string }[] = [
  { id: "appearance", label: "Appearance", keywords: "theme accent color dark light" },
  { id: "dock", label: "Dock", keywords: "size position magnification" },
  { id: "fonts", label: "Fonts", keywords: "typeface text size rendering" },
  { id: "topbar", label: "Menubar", keywords: "clock date battery launcher" },
  { id: "datetime", label: "Date & Time", keywords: "clock time zone timezone hour 24 12 ntp automatic seconds" },
  { id: "wallpaper", label: "Wallpaper", keywords: "background desktop picture" },
  { id: "displays", label: "Displays", keywords: "monitor screen resolution workspaces" },
  { id: "keyboard", label: "Keyboard", keywords: "layout input source shortcuts" },
  { id: "extensions", label: "Extensions", keywords: "plugins web extensions" },
  { id: "notifications", label: "Notifications", keywords: "banners do not disturb" },
  { id: "sharing", label: "Sharing", keywords: "files web remote login hostname" },
  { id: "printers", label: "Printers", keywords: "print cups paper" },
  { id: "accessibility", label: "Accessibility", keywords: "larger text size zoom vision screen reader orca contrast motion" },
  { id: "system", label: "System", keywords: "language about version" },
];
