/**
 * The shortcuts that work anywhere on the desktop, as Settings lists them.
 * `ui/context/windows/useGlobalShortcuts.ts` carries them out.
 */
export const GLOBAL_SHORTCUTS: readonly { title: string; items: readonly (readonly [label: string, ...keys: string[]])[] }[] = [
  {
    title: "Launcher and switchers",
    items: [
      ["Open the launcher", "Super"],
      ["Search menus", "Meta+Shift+K"],
      ["Switch windows", "Alt+Tab"],
      ["Cycle app windows", "Alt+`"],
      ["Reopen closed window", "Alt+Shift+T"],
      ["Switch windows backwards", "Alt+Shift+Tab"],
      ["Switch windows of the same app", "Alt+`"],
      ["Overview", "Meta+Up", "Meta+Down", "F3"],
    ],
  },
  {
    title: "Window actions",
    items: [
      ["Close window", "Alt+W", "Alt+F4"],
      ["Minimize", "Alt+M"],
      ["Maximize", "Alt+F"],
      ["Full screen", "F11"],
      ["Tile left", "Meta+Alt+Left"],
      ["Tile right", "Meta+Alt+Right"],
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

/** Chords the compositor keeps for the shell while the session is unlocked. */
export const GRABBED_CHORDS: readonly string[] = [
  // Super tapped alone, as in GNOME.
  "Meta",
  "Alt+Tab",
  "Alt+Shift+Tab",
  "Alt+grave",
  "Alt+Shift+grave",
  "Alt+Shift+T",
  "Alt+Shift+t",
  "Alt+F4",
  "Alt+w",
  "Alt+m",
  "Alt+f",
  "Meta+Alt+Left",
  "Meta+Alt+Right",
  "F3",
  "F11",
  "Print",
  "Meta+Return",
  "Meta+Left",
  "Meta+Right",
  "Meta+Shift+Left",
  "Meta+Shift+Right",
  "Meta+Up",
  "Meta+Down",
  "Meta+Shift+k",
  "Meta+l",
  "Meta+1",
  "Meta+2",
  "Meta+3",
  "Meta+4",
  "Meta+5",
  "Meta+6",
  "Meta+7",
  "Meta+8",
  "Meta+9",
];

/** Key names of the page that the compositor spells its own way. */
const KEYSYMS: Record<string, string> = {
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
  ArrowDown: "Down",
  Enter: "Return",
  PrintScreen: "Print",
  "`": "grave",
};

const GRABBED = new Set(GRABBED_CHORDS.map((chord) => chord.toLowerCase()));

/** Whether a key pressed in the page is one of `GRABBED_CHORDS`. */
export function isGrabbedChord(
  e: Pick<KeyboardEvent, "key" | "metaKey" | "altKey" | "shiftKey" | "ctrlKey">,
): boolean {
  if (e.ctrlKey) return false;
  const key = KEYSYMS[e.key] ?? e.key;
  const isModifier = key === "Meta" || key === "Alt" || key === "Shift";
  const chord = [
    e.metaKey && "Meta",
    e.altKey && "Alt",
    e.shiftKey && "Shift",
    !isModifier && key,
  ].filter(Boolean);
  return GRABBED.has(chord.join("+").toLowerCase());
}
