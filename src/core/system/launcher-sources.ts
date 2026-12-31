/** What the launcher searches besides apps and folders; Settings ▸ Menubar switches each off. */
export const LAUNCHER_SOURCES = [
  { id: "settings", label: "Settings panels" },
  { id: "recent-files", label: "Recent Files" },
  { id: "files", label: "Files in your home folder" },
  { id: "actions", label: "Actions" },
  { id: "pages", label: "Bookmarks and history" },
  { id: "calculator", label: "Calculator" },
  { id: "commands", label: "Terminal commands" },
  { id: "web", label: "Web search" },
] as const;

export type LauncherSourceId = (typeof LAUNCHER_SOURCES)[number]["id"];

/**
 * The Settings panels the launcher can open (`launchApp("settings", { payload: id })`).
 * The keywords are translated as one text, so they are found in both languages.
 */
export const LAUNCHER_SETTINGS_PANES: readonly { id: string; label: string; keywords: string }[] = [
  { id: "appearance", label: "Appearance", keywords: "theme accent color dark light fonts typeface text size rendering" },
  { id: "dock", label: "Desktop & Dock", keywords: "dock size position magnification tooltips desktop icons" },
  { id: "topbar", label: "Menubar", keywords: "clock date battery launcher" },
  { id: "datetime", label: "Date & Time", keywords: "clock time zone timezone hour 24 12 ntp automatic seconds" },
  { id: "protection", label: "System Protection", keywords: "restore point snapshot rollback undo update backup previous versions btrfs" },
  { id: "wallpaper", label: "Wallpaper", keywords: "background desktop picture" },
  { id: "displays", label: "Displays", keywords: "monitor screen resolution workspaces" },
  { id: "keyboard", label: "Keyboard", keywords: "layout input source shortcuts" },
  { id: "sound", label: "Sound", keywords: "volume audio speaker microphone output input" },
  { id: "webcam", label: "Webcam", keywords: "camera video preview photo microphone" },
  { id: "default-apps", label: "Applications", keywords: "default apps open with browser" },
  { id: "extensions", label: "Plugins", keywords: "extensions plugins user css js" },
  { id: "network", label: "Network", keywords: "wifi internet ethernet connection" },
  { id: "notifications", label: "Notifications", keywords: "banners do not disturb" },
  { id: "sharing", label: "Sharing", keywords: "files web remote login hostname" },
  { id: "printers", label: "Printers", keywords: "print cups paper" },
  { id: "accessibility", label: "Accessibility", keywords: "larger text size zoom vision screen reader orca contrast motion" },
  { id: "system", label: "System", keywords: "language about version" },
  { id: "users", label: "Users", keywords: "account password picture login" },
];
