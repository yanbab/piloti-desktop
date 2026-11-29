/**
 * Menus for apps that export none: their keyboard shortcuts, as menus. Choosing
 * an item types the shortcut into the window. Written from each app's default
 * shortcuts, so a shortcut changed in the app is not followed here.
 */
import { _ } from "@/core/util/i18n";

/** A menu line: its label and shortcut (`Ctrl+Shift+T`); `null` is a separator. */
export type ShortcutItem = readonly [label: string, shortcut: string] | null;

export interface ShortcutSection {
  title: string;
  items: ShortcutItem[];
}

/** `Ctrl+Shift+T` as `domicile key` takes it: `ctrl+shift+t`. */
export function toKeyChord(shortcut: string): string {
  const names: Record<string, string> = { "+": "plus", "-": "minus", pageup: "Prior", pagedown: "Next" };
  return shortcut
    .split(/\+(?!$)/)
    .map((part) => names[part.toLowerCase()] ?? (part.length === 1 || /^(ctrl|shift|alt|super)$/i.test(part) ? part.toLowerCase() : part))
    .join("+");
}

const clipboard = (): ShortcutItem[] => [
  [_("Cut"), "Ctrl+X"],
  [_("Copy"), "Ctrl+C"],
  [_("Paste"), "Ctrl+V"],
  null,
  [_("Select All"), "Ctrl+A"],
];

/** The Edit menu of any window that has none of its own. */
export function genericEditItems(): ShortcutItem[] {
  return [[_("Undo"), "Ctrl+Z"], [_("Redo"), "Ctrl+Shift+Z"], null, ...clipboard()];
}

const zoom = (): ShortcutItem[] => [
  [_("Zoom In"), "Ctrl++"],
  [_("Zoom Out"), "Ctrl+-"],
  [_("Actual Size"), "Ctrl+0"],
];

interface BrowserShortcuts {
  privateWindow: readonly [string, string];
  downloads: string;
}

function browserMenus({ privateWindow, downloads }: BrowserShortcuts): ShortcutSection[] {
  return [
    {
      title: _("File"),
      items: [
        [_("New Tab"), "Ctrl+T"],
        [_("New Window"), "Ctrl+N"],
        privateWindow,
        [_("Open File…"), "Ctrl+O"],
        null,
        [_("Save Page As…"), "Ctrl+S"],
        [_("Print…"), "Ctrl+P"],
        null,
        [_("Close Tab"), "Ctrl+W"],
      ],
    },
    {
      title: _("Edit"),
      items: [[_("Undo"), "Ctrl+Z"], [_("Redo"), "Ctrl+Shift+Z"], null, ...clipboard(), null, [_("Find in Page…"), "Ctrl+F"]],
    },
    {
      title: _("View"),
      items: [[_("Reload"), "Ctrl+R"], null, ...zoom(), null, [_("Full Screen"), "F11"]],
    },
    {
      title: _("History"),
      items: [
        [_("Back"), "Alt+Left"],
        [_("Forward"), "Alt+Right"],
        null,
        [_("Show History"), "Ctrl+H"],
        [_("Reopen Closed Tab"), "Ctrl+Shift+T"],
      ],
    },
    {
      title: _("Bookmarks"),
      items: [
        [_("Bookmark This Page"), "Ctrl+D"],
        [_("Manage Bookmarks"), "Ctrl+Shift+O"],
        null,
        [_("Downloads"), downloads],
      ],
    },
  ];
}

function geanyMenus(): ShortcutSection[] {
  return [
    {
      title: _("File"),
      items: [
        [_("New"), "Ctrl+N"],
        [_("Open…"), "Ctrl+O"],
        null,
        [_("Save"), "Ctrl+S"],
        [_("Save All"), "Ctrl+Shift+S"],
        [_("Print…"), "Ctrl+P"],
        null,
        [_("Close"), "Ctrl+W"],
        [_("Close All"), "Ctrl+Shift+W"],
      ],
    },
    {
      title: _("Edit"),
      // Geany's own redo.
      items: [[_("Undo"), "Ctrl+Z"], [_("Redo"), "Ctrl+Y"], null, ...clipboard(), null, [_("Duplicate Line"), "Ctrl+D"], [_("Toggle Comment"), "Ctrl+E"]],
    },
    {
      title: _("Search"),
      items: [
        [_("Find…"), "Ctrl+F"],
        [_("Replace…"), "Ctrl+H"],
        [_("Find in Files…"), "Ctrl+Shift+F"],
        null,
        [_("Go to Line…"), "Ctrl+L"],
      ],
    },
    { title: _("View"), items: zoom() },
    { title: _("Help"), items: [[_("Geany Help"), "F1"]] },
  ];
}

function qpdfviewMenus(): ShortcutSection[] {
  return [
    {
      title: _("File"),
      items: [
        [_("Open…"), "Ctrl+O"],
        [_("Reload"), "F5"],
        [_("Print…"), "Ctrl+P"],
        null,
        [_("Close Tab"), "Ctrl+W"],
        [_("Close All"), "Ctrl+Shift+W"],
      ],
    },
    { title: _("Edit"), items: [[_("Find…"), "Ctrl+F"], [_("Copy"), "Ctrl+C"]] },
    {
      title: _("View"),
      items: [
        [_("Zoom In"), "Ctrl+Up"],
        [_("Zoom Out"), "Ctrl+Down"],
        [_("Actual Size"), "Ctrl+0"],
        null,
        [_("Full Screen"), "F11"],
        [_("Presentation"), "F12"],
      ],
    },
  ];
}

const chromiumHelp = (): ShortcutSection => ({ title: _("Help"), items: [[_("Help Center"), "F1"]] });

const APPS: Array<{ ids: string[]; menus: () => ShortcutSection[] }> = [
  {
    ids: ["firefox", "firefox-esr", "org.mozilla.firefox"],
    menus: () => browserMenus({ privateWindow: [_("New Private Window"), "Ctrl+Shift+P"], downloads: "Ctrl+Shift+Y" }),
  },
  {
    ids: ["chromium", "chromium-browser", "org.chromium.chromium", "google-chrome", "com.google.chrome"],
    menus: () => [...browserMenus({ privateWindow: [_("New Incognito Window"), "Ctrl+Shift+N"], downloads: "Ctrl+J" }), chromiumHelp()],
  },
  { ids: ["geany", "org.geany.geany"], menus: geanyMenus },
  { ids: ["qpdfview", "qpdfview.local.qpdfview", "net.launchpad.qpdfview"], menus: qpdfviewMenus },
];

/** The shortcut menus of the first of these ids (desktop id, app id) that has some. */
export function findShortcutMenus(ids: ReadonlyArray<string | undefined>): ShortcutSection[] | undefined {
  for (const id of ids) {
    const key = id?.replace(/\.desktop$/i, "").toLowerCase();
    const app = key && APPS.find((a) => a.ids.includes(key));
    if (app) return app.menus();
  }
  return undefined;
}
