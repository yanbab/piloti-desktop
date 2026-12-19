/**
 * What an X11 window says about its menus. Apart from `xdg-app-menu.ts`, and
 * with no imports: the native entry loads this (through `system-commands.ts`)
 * before `$HOME` is known, so it must not pull the translations in.
 */

export interface X11WindowMenuInfo {
  windowId: number;
  pid?: number;
  wmClasses: string[];
  kdeAppMenu?: { busName: string; path: string };
  gtkMenus?: {
    busName: string;
    menubarPath?: string;
    appmenuPath?: string;
    appActionPath?: string;
    winActionPath?: string;
  };
}

function cleanXpropString(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed || /not found\.?$/i.test(trimmed) || /no such atom/i.test(trimmed)) {
    return undefined;
  }
  const quoted = /^"(.*)"$/.exec(trimmed);
  const val = quoted ? quoted[1]! : trimmed;
  return val && val !== "null" ? val : undefined;
}

function cleanXpropObjectPath(raw: string): string | undefined {
  const val = cleanXpropString(raw);
  return val?.startsWith("/") ? val : undefined;
}

/**
 * Parses `xprop` output collected for the active X11/Xwayland window.
 */
export function parseX11WindowMenuProps(rawOutput: string): X11WindowMenuInfo | null {
  let windowId: number | undefined;
  let pid: number | undefined;
  const wmClasses: string[] = [];
  let kdeService: string | undefined;
  let kdePath: string | undefined;
  let gtkBusName: string | undefined;
  let gtkAppPath: string | undefined;
  let gtkWinPath: string | undefined;
  let gtkMenubarPath: string | undefined;
  let gtkAppmenuPath: string | undefined;

  for (const line of rawOutput.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("XID=")) {
      const parsed = Number.parseInt(trimmed.slice(4), 16);
      if (Number.isFinite(parsed) && parsed > 0) windowId = parsed;
      continue;
    }
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const rhs = trimmed.slice(eq + 1).trim();

    if (key === "_NET_WM_PID") {
      const n = Number.parseInt(rhs, 10);
      if (Number.isFinite(n) && n > 0) pid = n;
    } else if (key === "WM_CLASS") {
      for (const m of rhs.matchAll(/"([^"]+)"/g)) {
        if (m[1] && !wmClasses.includes(m[1])) wmClasses.push(m[1]);
      }
    } else if (key === "_KDE_NET_WM_APPMENU_SERVICE_NAME") {
      kdeService = cleanXpropString(rhs);
    } else if (key === "_KDE_NET_WM_APPMENU_OBJECT_PATH") {
      kdePath = cleanXpropObjectPath(rhs);
    } else if (key === "_GTK_UNIQUE_BUS_NAME") {
      gtkBusName = cleanXpropString(rhs);
    } else if (key === "_GTK_APPLICATION_OBJECT_PATH") {
      gtkAppPath = cleanXpropObjectPath(rhs);
    } else if (key === "_GTK_WINDOW_OBJECT_PATH") {
      gtkWinPath = cleanXpropObjectPath(rhs);
    } else if (key === "_GTK_MENUBAR_OBJECT_PATH") {
      gtkMenubarPath = cleanXpropObjectPath(rhs);
    } else if (key === "_GTK_APPMENU_OBJECT_PATH") {
      gtkAppmenuPath = cleanXpropObjectPath(rhs);
    }
  }

  if (windowId === undefined) return null;
  const info: X11WindowMenuInfo = { windowId, wmClasses };
  if (pid !== undefined) info.pid = pid;
  if (kdeService && kdePath?.startsWith("/")) {
    info.kdeAppMenu = { busName: kdeService, path: kdePath };
  }
  if (gtkBusName && (gtkMenubarPath || gtkAppmenuPath)) {
    info.gtkMenus = {
      busName: gtkBusName,
      menubarPath: gtkMenubarPath,
      appmenuPath: gtkAppmenuPath,
      appActionPath: gtkAppPath,
      winActionPath: gtkWinPath,
    };
  }
  return info;
}
