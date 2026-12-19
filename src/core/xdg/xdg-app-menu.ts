import { _ } from "@/core/util/i18n";
import type { Piloti } from "@/core/ports/piloti";
import {
  appMenu,
  MenuEntryKind as AppMenuEntryKind,
  ToggleKind as AppMenuToggleKind,
  type AppMenuEntry,
} from "@domicile-desktop/sdk/app-menu";
import {
  MenuEntryKind,
  ToggleKind,
  watchMenu,
  type MenuEntry as DbusMenuEntry,
  type WatchedMenu,
} from "@domicile-desktop/sdk/dbusmenu";
import { Bus, ListenedKind } from "@domicile-desktop/sdk/system";
import type { XdgDesktopEntry } from "./xdg-desktop-entry";

export interface RemoteMenuItemEntry {
  kind: "item";
  id: string;
  label: string;
  enabled: boolean;
  shortcut?: string;
  checked?: boolean;
  toggleKind?: "checkmark" | "radio";
  submenu?: RemoteMenuEntry[];
  activate?: () => Promise<void> | void;
}

export interface RemoteMenuSeparatorEntry {
  kind: "separator";
  id: string;
}

export type RemoteMenuEntry = RemoteMenuItemEntry | RemoteMenuSeparatorEntry;

export interface RemoteMenuSection {
  title: string;
  items: RemoteMenuEntry[];
}

export interface RemoteGlobalMenu {
  source: "app-menu" | "gtk-menus" | "dbusmenu" | "gtk-actions" | "desktop-actions" | "shortcuts";
  busName?: string;
  sections: RemoteMenuSection[];
  appActions: RemoteMenuEntry[];
  aboutToShowSection?: (index: number) => void;
  cleanup: () => void;
}

function mapAppMenuEntries(
  entries: readonly AppMenuEntry[],
  onClickItem: (id: number) => void
): RemoteMenuEntry[] {
  return entries.map((entry) => {
    if (entry.kind === AppMenuEntryKind.Separator) {
      return { kind: "separator", id: `appmenu-sep-${entry.id}` };
    }
    const submenu =
      entry.submenu && entry.submenu.length > 0
        ? mapAppMenuEntries(entry.submenu, onClickItem)
        : undefined;
    return {
      kind: "item",
      id: `appmenu-${entry.id}`,
      label: entry.label,
      enabled: entry.enabled,
      shortcut: entry.accelerator?.label,
      checked: entry.toggle?.checked,
      toggleKind:
        entry.toggle?.kind === AppMenuToggleKind.Radio
          ? "radio"
          : entry.toggle?.kind === AppMenuToggleKind.Checkmark
            ? "checkmark"
            : undefined,
      submenu,
      activate: submenu ? undefined : () => onClickItem(entry.id),
    };
  });
}

/**
 * Converts a Domicile Electron `DomicileBrowserWindow.menu` JSON string into
 * a `RemoteGlobalMenu` backed by `piloti.browser.clickMenu`.
 */
export function buildRemoteMenuFromBrowserAppMenu(
  rawMenuJson: string | null | undefined,
  onClickItem: (id: number) => void
): RemoteGlobalMenu | null {
  if (!rawMenuJson) return null;
  let parsed: readonly AppMenuEntry[];
  try {
    parsed = appMenu(rawMenuJson);
  } catch {
    return null;
  }
  const sections: RemoteMenuSection[] = [];
  const appActions: RemoteMenuEntry[] = [];
  for (const entry of parsed) {
    if (entry.kind === AppMenuEntryKind.Item && entry.submenu && entry.submenu.length > 0) {
      sections.push({
        title: entry.label,
        items: mapAppMenuEntries(entry.submenu, onClickItem),
      });
    } else {
      appActions.push(...mapAppMenuEntries([entry], onClickItem));
    }
  }
  if (sections.length === 0 && appActions.length === 0) return null;
  return {
    source: "app-menu",
    sections,
    appActions,
    cleanup: () => {},
  };
}

export interface GtkActionDescriptor {
  enabled: boolean;
  paramType: string;
  state?: unknown;
}

export interface GtkMenuRawItem {
  label?: string;
  action?: string;
  target?: unknown;
  accel?: string;
  section?: [number, number];
  submenu?: [number, number];
}

export interface GtkMenuRawGroup {
  group: number;
  menu: number;
  items: GtkMenuRawItem[];
}

/**
 * Strips GTK mnemonic markers (`_File` -> `File`, `__` -> `_`).
 */
export function stripGtkMnemonic(raw: string): string {
  return raw.replaceAll(/_(_?)/g, "$1").trim();
}

const KEY_NAME_MAP: Record<string, string> = {
  plus: "+",
  minus: "-",
  equal: "=",
  comma: ",",
  period: ".",
  slash: "/",
  bracketleft: "[",
  bracketright: "]",
  return: "Enter",
  escape: "Esc",
  backspace: "Backspace",
  space: "Space",
  question: "?",
};

function formatShortcutKeyName(key: string): string {
  const lower = key.toLowerCase();
  return KEY_NAME_MAP[lower] ?? (key.length === 1 ? key.toUpperCase() : key);
}

/**
 * Converts GTK accelerator notation (`<Primary>n`, `<Control><Shift>T`) into
 * readable shortcut labels (`Ctrl+N`, `Ctrl+Shift+T`).
 */
export function formatGtkAccel(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const modifiers: string[] = [];
  let rest = trimmed;

  const modRegex = /^<(Primary|Control|Ctrl|Shift|Alt|Mod1|Super|Meta)>/i;
  while (true) {
    const match = modRegex.exec(rest);
    if (!match) break;
    const mod = match[1]!.toLowerCase();
    if (mod === "primary" || mod === "control" || mod === "ctrl") {
      if (!modifiers.includes("Ctrl")) modifiers.push("Ctrl");
    } else if (mod === "shift") {
      if (!modifiers.includes("Shift")) modifiers.push("Shift");
    } else if (mod === "alt" || mod === "mod1") {
      if (!modifiers.includes("Alt")) modifiers.push("Alt");
    } else if (mod === "super" || mod === "meta") {
      if (!modifiers.includes("Super")) modifiers.push("Super");
    }
    rest = rest.slice(match[0].length);
  }

  const formattedKey = formatShortcutKeyName(rest);

  return modifiers.length > 0
    ? `${modifiers.join("+")}+${formattedKey}`
    : formattedKey;
}

/**
 * Formats a `com.canonical.dbusmenu` `shortcut` property (`aas`, e.g.
 * `[["Control", "Shift", "S"]]`) into a human-readable label (`Ctrl+Shift+S`).
 */
export function formatDbusMenuShortcut(raw: unknown): string | undefined {
  const outer = unwrapVariant(raw);
  if (!Array.isArray(outer) || outer.length === 0) return undefined;
  const firstChord = unwrapVariant(outer[0]);
  if (!Array.isArray(firstChord) || firstChord.length === 0) return undefined;
  const parts = firstChord
    .map((p) => unwrapVariant(p))
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  if (parts.length === 0) return undefined;

  const modifiers: string[] = [];
  let key: string | undefined;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    const lower = part.toLowerCase();
    if (i < parts.length - 1) {
      if (lower === "control" || lower === "primary" || lower === "ctrl") {
        if (!modifiers.includes("Ctrl")) modifiers.push("Ctrl");
      } else if (lower === "shift") {
        if (!modifiers.includes("Shift")) modifiers.push("Shift");
      } else if (lower === "alt" || lower === "mod1") {
        if (!modifiers.includes("Alt")) modifiers.push("Alt");
      } else if (lower === "super" || lower === "meta") {
        if (!modifiers.includes("Super")) modifiers.push("Super");
      }
    } else {
      key = formatShortcutKeyName(part);
    }
  }
  if (!key) return undefined;
  return modifiers.length > 0 ? `${modifiers.join("+")}+${key}` : key;
}

/**
 * Extracts item ID -> formatted shortcut from `com.canonical.dbusmenu.GetLayout`
 * return body (`u(ia{sv}av)`).
 */
export function extractDbusMenuShortcutsFromLayout(
  rawBody: unknown
): Map<number, string> {
  const shortcuts = new Map<number, string>();
  if (!Array.isArray(rawBody) || rawBody.length < 2) return shortcuts;

  const walk = (rawNode: unknown) => {
    const node = unwrapVariant(rawNode);
    if (!Array.isArray(node) || node.length < 3) return;
    const id = Number(node[0]);
    const props = node[1];
    const children = node[2];
    if (Number.isFinite(id) && props && typeof props === "object" && "shortcut" in props) {
      const formatted = formatDbusMenuShortcut((props as Record<string, unknown>).shortcut);
      if (formatted) shortcuts.set(id, formatted);
    }
    if (Array.isArray(children)) {
      for (const child of children) walk(child);
    }
  };

  walk(rawBody[1]);
  return shortcuts;
}

/**
 * Parses `com.canonical.AppMenu.Registrar.GetMenus()` return body (`a(uso)`).
 */
export function parseRegistrarMenus(
  rawBodyFirstArg: unknown
): Array<{ windowId: number; busName: string; path: string }> {
  if (!Array.isArray(rawBodyFirstArg)) return [];
  const out: Array<{ windowId: number; busName: string; path: string }> = [];
  for (const item of rawBodyFirstArg) {
    if (!Array.isArray(item) || item.length < 3) continue;
    const windowId = Number(item[0]);
    const busName = typeof item[1] === "string" ? item[1] : "";
    const path = typeof item[2] === "string" ? item[2] : "";
    if (Number.isFinite(windowId) && busName && path.startsWith("/") && path !== "/") {
      out.push({ windowId, busName, path });
    }
  }
  return out;
}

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
  if (!trimmed || /not found\.?$/i.test(trimmed)) return undefined;
  const quoted = /^"(.*)"$/.exec(trimmed);
  const val = quoted ? quoted[1]! : trimmed;
  return val && val !== "null" ? val : undefined;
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
      kdePath = cleanXpropString(rhs);
    } else if (key === "_GTK_UNIQUE_BUS_NAME") {
      gtkBusName = cleanXpropString(rhs);
    } else if (key === "_GTK_APPLICATION_OBJECT_PATH") {
      gtkAppPath = cleanXpropString(rhs);
    } else if (key === "_GTK_WINDOW_OBJECT_PATH") {
      gtkWinPath = cleanXpropString(rhs);
    } else if (key === "_GTK_MENUBAR_OBJECT_PATH") {
      gtkMenubarPath = cleanXpropString(rhs);
    } else if (key === "_GTK_APPMENU_OBJECT_PATH") {
      gtkAppmenuPath = cleanXpropString(rhs);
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

/**
 * Extracts `<interface name="...">` and `<node name="...">` declarations from
 * D-Bus XML introspection output.
 */
export function parseDbusIntrospectXml(xml: string): {
  interfaces: string[];
  childNodes: string[];
} {
  const interfaces: string[] = [];
  const childNodes: string[] = [];

  for (const match of xml.matchAll(/<interface\s+name=["']([^"']+)["']/g)) {
    interfaces.push(match[1]!);
  }
  for (const match of xml.matchAll(/<node\s+name=["']([^"']+)["']/g)) {
    const name = match[1];
    if (name && !name.startsWith("/")) {
      childNodes.push(name);
    }
  }
  return { interfaces, childNodes };
}

function unwrapVariant(val: unknown): unknown {
  if (
    val !== null &&
    typeof val === "object" &&
    "value" in (val as Record<string, unknown>) &&
    Object.keys(val as Record<string, unknown>).length <= 2
  ) {
    return (val as { value: unknown }).value;
  }
  return val;
}

function toVariantSignature(val: unknown): { signature: string; value: unknown } | null {
  if (
    val !== null &&
    typeof val === "object" &&
    "signature" in (val as Record<string, unknown>) &&
    "value" in (val as Record<string, unknown>)
  ) {
    return val as { signature: string; value: unknown };
  }
  const inner = unwrapVariant(val);
  if (typeof inner === "string") return { signature: "s", value: inner };
  if (typeof inner === "boolean") return { signature: "b", value: inner };
  if (typeof inner === "number") {
    return Number.isInteger(inner)
      ? { signature: "i", value: inner }
      : { signature: "d", value: inner };
  }
  return null;
}

/**
 * Parses `org.gtk.Actions.DescribeAll()` return body (`a{s(bgav)}`).
 */
export function parseGtkActionsDescribeAll(
  rawBodyFirstArg: unknown
): Map<string, GtkActionDescriptor> {
  const out = new Map<string, GtkActionDescriptor>();
  if (!rawBodyFirstArg || typeof rawBodyFirstArg !== "object") return out;

  for (const [name, desc] of Object.entries(
    rawBodyFirstArg as Record<string, unknown>
  )) {
    if (!Array.isArray(desc) || desc.length < 3) continue;
    const enabled = Boolean(desc[0]);
    const paramType = typeof desc[1] === "string" ? desc[1] : "";
    const stateArr = Array.isArray(desc[2]) ? desc[2] : [];
    const state = stateArr.length > 0 ? unwrapVariant(stateArr[0]) : undefined;
    out.set(name, { enabled, paramType, state });
  }
  return out;
}

/**
 * Parses `org.gtk.Menus.Start()` return body (`a(uuaa{sv})`).
 */
export function parseGtkMenusStartResponse(
  rawBodyFirstArg: unknown
): GtkMenuRawGroup[] {
  if (!Array.isArray(rawBodyFirstArg)) return [];
  const groups: GtkMenuRawGroup[] = [];

  for (const entry of rawBodyFirstArg) {
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const group = Number(entry[0]);
    const menu = Number(entry[1]);
    const rawItems = Array.isArray(entry[2]) ? entry[2] : [];
    if (!Number.isFinite(group) || !Number.isFinite(menu)) continue;

    const items: GtkMenuRawItem[] = [];
    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== "object") continue;
      const dict = rawItem as Record<string, unknown>;
      const item: GtkMenuRawItem = {};
      if ("label" in dict) {
        const v = unwrapVariant(dict.label);
        if (typeof v === "string") item.label = v;
      }
      if ("action" in dict) {
        const v = unwrapVariant(dict.action);
        if (typeof v === "string") item.action = v;
      }
      if ("target" in dict) {
        item.target = dict.target;
      }
      if ("accel" in dict) {
        const v = unwrapVariant(dict.accel);
        if (typeof v === "string") item.accel = v;
      }
      if (":section" in dict) {
        const v = unwrapVariant(dict[":section"]);
        if (Array.isArray(v) && v.length >= 2) {
          item.section = [Number(v[0]), Number(v[1])];
        }
      }
      if (":submenu" in dict) {
        const v = unwrapVariant(dict[":submenu"]);
        if (Array.isArray(v) && v.length >= 2) {
          item.submenu = [Number(v[0]), Number(v[1])];
        }
      }
      items.push(item);
    }
    groups.push({ group, menu, items });
  }

  return groups;
}

/**
 * Resolves `org.gtk.Menus` group/menu trees into top-level Global Menu bar
 * sections (`sections`) or flat `appActions` items.
 */
export function buildSectionsFromGtkMenus(
  rawGroups: readonly GtkMenuRawGroup[],
  options: {
    actionsByFullName: Map<string, GtkActionDescriptor>;
    resolveAction?: (fullName: string) => GtkActionDescriptor | undefined;
    onActivate: (action: string, target?: unknown) => Promise<void> | void;
  }
): {
  sections: RemoteMenuSection[];
  appActions: RemoteMenuEntry[];
  referencedGroups: number[];
} {
  const map = new Map<string, GtkMenuRawItem[]>();
  const referencedGroups = new Set<number>();
  for (const g of rawGroups) {
    referencedGroups.add(g.group);
    map.set(`${g.group}:${g.menu}`, g.items);
  }

  let seq = 0;

  const resolveItems = (
    group: number,
    menu: number,
    visited: Set<string>
  ): RemoteMenuEntry[] => {
    const key = `${group}:${menu}`;
    if (visited.has(key)) return [];
    const nextVisited = new Set(visited);
    nextVisited.add(key);

    const items = map.get(key) ?? [];
    const result: RemoteMenuEntry[] = [];

    for (const raw of items) {
      if (raw.section) {
        const sectionItems = resolveItems(
          raw.section[0],
          raw.section[1],
          nextVisited
        );
        if (sectionItems.length > 0) {
          if (
            result.length > 0 &&
            result[result.length - 1]?.kind !== "separator"
          ) {
            result.push({ kind: "separator", id: `sep-${++seq}` });
          }
          result.push(...sectionItems);
        }
        continue;
      }

      if (raw.submenu) {
        const subItems = resolveItems(
          raw.submenu[0],
          raw.submenu[1],
          nextVisited
        );
        const label = stripGtkMnemonic(raw.label ?? "");
        if (!label) continue;
        result.push({
          kind: "item",
          id: `sub-${++seq}-${label}`,
          label,
          enabled: subItems.length > 0,
          submenu: subItems,
        });
        continue;
      }

      const label = stripGtkMnemonic(raw.label ?? "");
      if (!label) continue;
      const actionName = raw.action;
      const desc = actionName
        ? (options.actionsByFullName.get(actionName) ?? options.resolveAction?.(actionName))
        : undefined;
      const enabled = actionName ? (desc ? desc.enabled : true) : false;
      const targetVal = raw.target !== undefined ? unwrapVariant(raw.target) : undefined;
      let checked: boolean | undefined;
      let toggleKind: "checkmark" | "radio" | undefined;
      if (targetVal !== undefined && desc && desc.state !== undefined) {
        checked = targetVal === desc.state;
        toggleKind = "radio";
      } else if (desc && typeof desc.state === "boolean") {
        checked = desc.state;
        toggleKind = "checkmark";
      }

      result.push({
        kind: "item",
        id: `item-${++seq}-${actionName ?? label}`,
        label,
        enabled,
        shortcut: formatGtkAccel(raw.accel),
        checked,
        toggleKind,
        activate: actionName
          ? () => options.onActivate(actionName, raw.target)
          : undefined,
      });
    }

    while (result.length > 0 && result[result.length - 1]?.kind === "separator") {
      result.pop();
    }
    return result;
  };

  const rootItems = resolveItems(0, 0, new Set());
  const sections: RemoteMenuSection[] = [];
  const appActions: RemoteMenuEntry[] = [];

  // LibreOffice lists its whole menubar twice.
  const seenSections = new Set<string>();
  const signature = (items: readonly RemoteMenuEntry[]) =>
    items.map((i) => (i.kind === "item" ? i.label : "-")).join("\n");
  for (const entry of rootItems) {
    if (entry.kind === "item" && entry.submenu && entry.submenu.length > 0) {
      const key = `${entry.label}\n${signature(entry.submenu)}`;
      if (seenSections.has(key)) continue;
      seenSections.add(key);
      sections.push({ title: entry.label, items: entry.submenu });
    } else {
      appActions.push(entry);
    }
  }

  return {
    sections,
    appActions,
    referencedGroups: Array.from(referencedGroups),
  };
}

// The GApplication actions that belong in a Help menu.
const HELP_ACTION_ID = /^gact:app\.(help|about|shortcuts|show-help-overlay)$/;

/** Splits an app's loose actions into those of its application menu and of Help. */
export function splitHelpActions(entries: readonly RemoteMenuEntry[]): {
  app: RemoteMenuEntry[];
  help: RemoteMenuEntry[];
} {
  const isHelp = (entry: RemoteMenuEntry) => HELP_ACTION_ID.test(entry.id);
  return { app: entries.filter((e) => !isHelp(e)), help: entries.filter(isHelp) };
}

export function formatActionTitle(actionName: string): string {
  const clean = actionName.replace(/^(app|win)\./, "");
  return clean
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** Of no use in the app menu: the shell has its own, or they are for developers. */
const SKIPPED_GAPP_ACTIONS = new Set([
  "quit",
  "close",
  "close-window",
  // Nautilus: ends every window at once, opens the one in front a second time.
  "kill",
  "clone-window",
]);

const DBUS_TIMEOUT_MS = 1500;
const MAX_SCANNED_PATHS = 60;

/** The objects of one connection that carry menus or actions. */
export interface AppExports {
  menus: string[];
  actions: string[];
  dbusmenu?: string;
}

export interface GtkActionPaths {
  app?: string;
  win?: string;
  unity?: string;
  extra?: string[];
}

const isWindowPath = (path: string) => /\/window\/[^/]+$/.test(path);
const isUnityWindowPath = (path: string) => /\/com\/canonical\/unity\/gtk\/window\/[^/]+$/.test(path);

/** Where a connection's application and window actions are. */
export function gtkActionPaths(actions: readonly string[], base?: string): GtkActionPaths {
  // appmenu-gtk-module exports menus & unity/win actions on the same path.
  if (base && isUnityWindowPath(base)) {
    const unity = actions.includes(base) ? base : undefined;
    return { win: unity, unity };
  }
  // LibreOffice: the menus hang under the window itself.
  if (base && isWindowPath(base)) {
    return { win: actions.includes(base) ? base : undefined };
  }
  const app =
    base && actions.includes(base)
      ? base
      : actions.filter((path) => !isWindowPath(path)).sort((a, b) => a.length - b.length)[0];
  const win = actions.find((path) =>
    app ? path.startsWith(`${app}/window/`) : isWindowPath(path)
  );
  const unity = actions.find((path) => isUnityWindowPath(path));
  const extra = actions.filter((path) => path !== app && path !== win && path !== unity);
  return extra.length > 0 ? { app, win, unity, extra } : { app, win, unity };
}

/** The menu objects, grouped by the application or window they belong to. */
export function groupGtkMenus(
  exports: AppExports
): Array<{ menuPaths: string[]; paths: GtkActionPaths }> {
  const groups = new Map<string, string[]>();
  for (const path of exports.menus) {
    const base = path.replace(/\/menus\/[^/]+$/, "");
    groups.set(base, [...(groups.get(base) ?? []), path]);
  }
  return [...groups].map(([base, menuPaths]) => ({
    // The menubar before the application menu.
    menuPaths: menuPaths.sort((a, b) => Number(a.endsWith("/appmenu")) - Number(b.endsWith("/appmenu"))),
    paths: gtkActionPaths(exports.actions, base),
  }));
}

/**
 * Walks a connection's objects. Their paths can't be derived from its name
 * (`dconf-editor` is at `/ca/desrt/dconf_editor`, LibreOffice under numbered windows).
 */
async function scanExports(piloti: Piloti, busName: string): Promise<AppExports> {
  const out: AppExports = { menus: [], actions: [] };
  const queue = ["/"];
  for (let i = 0; i < queue.length && i < MAX_SCANNED_PATHS; i++) {
    const path = queue[i]!;
    const info = await introspectPath(piloti, busName, path);
    if (!info) {
      if (i === 0) break;
      continue;
    }
    if (info.interfaces.includes("com.canonical.dbusmenu")) out.dbusmenu ??= path;
    if (info.interfaces.includes("org.gtk.Menus")) out.menus.push(path);
    if (info.interfaces.includes("org.gtk.Actions")) out.actions.push(path);
    for (const child of info.childNodes) {
      queue.push(path === "/" ? `/${child}` : `${path}/${child}`);
    }
  }
  return out;
}

function mapDbusMenuEntries(
  entries: readonly DbusMenuEntry[],
  watched: WatchedMenu | null,
  shortcuts: ReadonlyMap<number, string>
): RemoteMenuEntry[] {
  return entries.map((entry) => {
    if (entry.kind === MenuEntryKind.Separator) {
      return { kind: "separator", id: `dbus-sep-${entry.id}` };
    }
    return {
      kind: "item",
      id: `dbus-${entry.id}`,
      label: entry.label,
      enabled: entry.enabled,
      shortcut: shortcuts.get(entry.id),
      checked: entry.toggle?.checked,
      toggleKind:
        entry.toggle?.kind === ToggleKind.Radio
          ? "radio"
          : entry.toggle?.kind === ToggleKind.Checkmark
            ? "checkmark"
            : undefined,
      submenu:
        entry.submenu && entry.submenu.length > 0
          ? mapDbusMenuEntries(entry.submenu, watched, shortcuts)
          : undefined,
      activate: () => {
        void watched?.click(entry.id);
      },
    };
  });
}

async function dbusCall(
  piloti: Piloti,
  destination: string,
  path: string,
  iface: string,
  member: string,
  signature = "",
  body: unknown[] = []
): Promise<unknown[] | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Some connections of an app never answer: do not wait for them.
    const res = await Promise.race([
      piloti.dbus.call({
        bus: Bus.Session,
        destination,
        path,
        interface: iface,
        member,
        signature,
        body,
      }),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), DBUS_TIMEOUT_MS);
      }),
    ]);
    return res?.match({
      Ok: (ok) => (Array.isArray(ok.body) ? ok.body : undefined),
      Err: () => undefined,
    });
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveAppBusNames(
  piloti: Piloti,
  options: {
    desktopId?: string;
    sandboxAppId?: string | null;
    wmClasses?: readonly string[];
    pid?: number | null;
  }
): Promise<string[]> {
  const found: string[] = [];
  const candidateNames = new Set<string>();
  for (const rawId of [options.desktopId, options.sandboxAppId, ...(options.wmClasses ?? [])]) {
    const clean = rawId?.replace(/\.desktop$/i, "").trim();
    if (clean && clean.includes(".")) candidateNames.add(clean);
  }
  for (const name of candidateNames) {
    const hasOwnerBody = await dbusCall(
      piloti,
      "org.freedesktop.DBus",
      "/org/freedesktop/DBus",
      "org.freedesktop.DBus",
      "NameHasOwner",
      "s",
      [name]
    );
    if (hasOwnerBody?.[0] === true && !found.includes(name)) found.push(name);
  }

  if (!options.pid && !options.sandboxAppId) return found;
  const namesBody = await dbusCall(
    piloti,
    "org.freedesktop.DBus",
    "/org/freedesktop/DBus",
    "org.freedesktop.DBus",
    "ListNames"
  );
  const names = Array.isArray(namesBody?.[0])
    ? (namesBody[0] as unknown[]).filter((n): n is string => typeof n === "string")
    : [];

  const sandboxId = options.sandboxAppId?.trim();
  if (sandboxId) {
    for (const name of names) {
      if (
        (name === sandboxId || name.startsWith(`${sandboxId}.`)) &&
        !found.includes(name)
      ) {
        found.push(name);
      }
    }
  }

  if (!options.pid) return found;

  // Unique names (`:1.42`) too: an app may own no well-known name (non-unique
  // GApplications, LibreOffice).
  const candidates = names.filter(
    (name) =>
      name !== "org.freedesktop.DBus" &&
      !name.startsWith("org.freedesktop.systemd") &&
      !name.startsWith("org.gtk.vfs")
  );
  const pids = await Promise.all(
    candidates.map(async (name) => {
      const body = await dbusCall(
        piloti,
        "org.freedesktop.DBus",
        "/org/freedesktop/DBus",
        "org.freedesktop.DBus",
        "GetConnectionUnixProcessID",
        "s",
        [name]
      );
      return Number(body?.[0]);
    })
  );
  const own = candidates.filter((_name, i) => pids[i] === options.pid);
  // Well-known names first: they read better and cover most apps.
  own.sort((x, y) => Number(x.startsWith(":")) - Number(y.startsWith(":")));
  for (const name of own) if (!found.includes(name)) found.push(name);
  return found;
}

async function introspectPath(
  piloti: Piloti,
  busName: string,
  path: string
): Promise<{ interfaces: string[]; childNodes: string[] } | undefined> {
  const body = await dbusCall(
    piloti,
    busName,
    path,
    "org.freedesktop.DBus.Introspectable",
    "Introspect"
  );
  const xml = body?.[0];
  if (typeof xml !== "string" || !xml) return undefined;
  return parseDbusIntrospectXml(xml);
}

async function readDbusMenuShortcuts(
  piloti: Piloti,
  busName: string,
  path: string
): Promise<Map<number, string>> {
  const body = await dbusCall(
    piloti,
    busName,
    path,
    "com.canonical.dbusmenu",
    "GetLayout",
    "iias",
    [0, -1, ["shortcut", "children-display"]]
  );
  return extractDbusMenuShortcutsFromLayout(body);
}

/**
 * Discovers live XDG / GTK / Canonical DBusMenu global menus and actions for
 * the active Wayland or X11/Xwayland window (falling back gracefully when an
 * app exports none).
 */
export async function discoverRemoteGlobalMenu(
  piloti: Piloti,
  options: {
    desktopId?: string;
    sandboxAppId?: string | null;
    pid?: number | null;
    desktopEntry?: XdgDesktopEntry;
    onDesktopAction?: (actionId: string) => void;
    inspectX11Window?: () => Promise<X11WindowMenuInfo | null>;
    onUpdate: (menu: RemoteGlobalMenu) => void;
  },
  isCancelled: () => boolean
): Promise<() => void> {
  let attemptCleanup: (() => void) | undefined;
  let retryWatchCleanup: (() => void) | undefined;
  const retryTimers: Array<ReturnType<typeof setTimeout>> = [];
  let disposed = false;

  const stopAll = () => {
    disposed = true;
    for (const t of retryTimers) clearTimeout(t);
    retryTimers.length = 0;
    retryWatchCleanup?.();
    retryWatchCleanup = undefined;
    attemptCleanup?.();
    attemptCleanup = undefined;
  };

  const cancelled = () => disposed || isCancelled();

  const desktopFallbackActions: RemoteMenuEntry[] = (
    options.desktopEntry?.actions ?? []
  ).map((act) => ({
    kind: "item",
    id: `desktop-act:${act.id}`,
    label: act.name,
    enabled: true,
    activate: () => options.onDesktopAction?.(act.id),
  }));

  const emitDesktopFallbackOnly = () => {
    if (desktopFallbackActions.length > 0 && !cancelled()) {
      options.onUpdate({
        source: "desktop-actions",
        sections: [],
        appActions: desktopFallbackActions,
        cleanup: () => {},
      });
    }
  };

  const watchDbusSignal = (
    opts: { sender?: string; interfaceName: string; path?: string },
    onSignal: (member: string, body: unknown) => void
  ): (() => void) => {
    let stopped = false;
    let listening: { stop: () => void } | undefined;
    void piloti.dbus
      .match({
        bus: Bus.Session,
        interface: opts.interfaceName,
        ...(opts.path ? { path: opts.path } : {}),
        ...(opts.sender ? { sender: opts.sender } : {}),
      })
      .then((res) =>
        res.match({
          Err: () => undefined,
          Ok: async (sub) => {
            listening = sub;
            if (stopped || cancelled()) {
              sub.stop();
              return;
            }
            const reader = sub.items.getReader();
            while (!stopped && !cancelled()) {
              const next = await reader.read();
              if (next.done) break;
              if (next.value.kind === ListenedKind.Heard) {
                onSignal(next.value.item.member, next.value.item.body);
              }
            }
          },
        })
      )
      .catch(() => undefined);

    return () => {
      stopped = true;
      listening?.stop();
    };
  };

  const startDbusMenuWatch = (
    busName: string,
    dbusMenuPath: string,
    registeredWindowId?: number
  ): (() => void) => {
    let watched: WatchedMenu | null = null;
    let latestEntries: readonly DbusMenuEntry[] = [];
    let latestShortcuts = new Map<number, string>();
    let stopUnregWatch: (() => void) | undefined;

    const emitMenu = () => {
      if (cancelled()) return;
      const sections: RemoteMenuSection[] = [];
      const appActions: RemoteMenuEntry[] = [];
      for (const entry of latestEntries) {
        if (
          entry.kind === MenuEntryKind.Item &&
          entry.submenu &&
          entry.submenu.length > 0
        ) {
          sections.push({
            title: entry.label,
            items: mapDbusMenuEntries(entry.submenu, watched, latestShortcuts),
          });
        } else {
          appActions.push(...mapDbusMenuEntries([entry], watched, latestShortcuts));
        }
      }
      if (sections.length === 0 && appActions.length === 0) return;
      options.onUpdate({
        source: "dbusmenu",
        busName,
        sections,
        appActions: appActions.length > 0 ? appActions : desktopFallbackActions,
        aboutToShowSection: (sectionIdx) => {
          let submenuIdx = 0;
          for (const entry of latestEntries) {
            if (
              entry.kind === MenuEntryKind.Item &&
              entry.submenu &&
              entry.submenu.length > 0
            ) {
              if (submenuIdx === sectionIdx) {
                void watched?.aboutToShow(entry.id);
                break;
              }
              submenuIdx += 1;
            }
          }
        },
        cleanup: () => {
          watched?.stop();
          stopUnregWatch?.();
        },
      });
    };

    watched = watchMenu(piloti, { bus: busName, path: dbusMenuPath }, (res) => {
      if (cancelled()) return;
      res.match({
        Ok: (entries) => {
          latestEntries = entries;
          emitMenu();
          void readDbusMenuShortcuts(piloti, busName, dbusMenuPath).then((map) => {
            if (cancelled() || map.size === 0) return;
            latestShortcuts = map;
            emitMenu();
          });
        },
        Err: () => {},
      });
    });

    if (registeredWindowId !== undefined) {
      stopUnregWatch = watchDbusSignal(
        {
          interfaceName: "com.canonical.AppMenu.Registrar",
          path: "/com/canonical/AppMenu/Registrar",
        },
        (member, body) => {
          if (
            member === "WindowUnregistered" &&
            Array.isArray(body) &&
            Number(body[0]) === registeredWindowId
          ) {
            void runAttempt();
          }
        }
      );
    }

    return () => {
      watched?.stop();
      stopUnregWatch?.();
    };
  };

  const loadGtkMenus = async (
    busName: string,
    groups: Array<{ menuPaths: string[]; paths: GtkActionPaths }>
  ): Promise<(() => void) | null> => {
    const endSubscriptions: Array<() => void> = [];
    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    let stopSignalWatches: Array<() => void> = [];

    const readAndEmit = async (): Promise<boolean> => {
      const sections: RemoteMenuSection[] = [];
      const gtkAppMenuItems: RemoteMenuEntry[] = [];

      for (const group of groups) {
        if (sections.length > 0 || gtkAppMenuItems.length > 0) break;

        const actionsByPath = new Map<string, Map<string, GtkActionDescriptor>>();
        const groupActions = new Map<string, GtkActionDescriptor>();

        const collectActions = async (
          path: string,
          prefixes: Array<"app" | "win" | "unity">
        ) => {
          const body = await dbusCall(
            piloti,
            busName,
            path,
            "org.gtk.Actions",
            "DescribeAll"
          );
          const map = parseGtkActionsDescribeAll(body?.[0]);
          actionsByPath.set(path, map);
          for (const prefix of prefixes) {
            for (const [k, v] of map) groupActions.set(`${prefix}.${k}`, v);
          }
        };

        if (group.paths.app) await collectActions(group.paths.app, ["app"]);
        if (group.paths.win && group.paths.win !== group.paths.unity) {
          await collectActions(group.paths.win, ["win"]);
        }
        if (group.paths.unity) {
          await collectActions(
            group.paths.unity,
            group.paths.unity === group.paths.win ? ["unity", "win"] : ["unity"]
          );
        }
        for (const extraPath of group.paths.extra ?? []) {
          if (!actionsByPath.has(extraPath)) {
            await collectActions(extraPath, []);
          }
        }
        if (cancelled()) return false;

        const resolveAction = (fullName: string): GtkActionDescriptor | undefined => {
          const direct = groupActions.get(fullName);
          if (direct) return direct;
          const dot = fullName.indexOf(".");
          const shortName = dot > 0 ? fullName.slice(dot + 1) : fullName;
          for (const map of actionsByPath.values()) {
            const hit = map.get(shortName);
            if (hit) return hit;
          }
          return undefined;
        };

        const activateAction = async (fullAction: string, target?: unknown) => {
          const dot = fullAction.indexOf(".");
          const prefix = dot > 0 ? fullAction.slice(0, dot) : "";
          const shortName = dot > 0 ? fullAction.slice(dot + 1) : fullAction;

          let targetPath: string | undefined;
          if (prefix === "app") {
            targetPath = group.paths.app ?? group.paths.win ?? group.paths.unity;
          } else if (prefix === "unity") {
            targetPath = group.paths.unity ?? group.paths.win ?? group.paths.app;
          } else if (prefix === "win") {
            targetPath = group.paths.win ?? group.paths.unity ?? group.paths.app;
          } else {
            for (const [p, map] of actionsByPath) {
              if (map.has(shortName)) {
                targetPath = p;
                break;
              }
            }
            targetPath ??= group.paths.win ?? group.paths.unity ?? group.paths.app;
          }
          if (!targetPath) return;
          const encodedTarget =
            target !== undefined ? toVariantSignature(target) : null;
          await dbusCall(
            piloti,
            busName,
            targetPath,
            "org.gtk.Actions",
            "Activate",
            "sava{sv}",
            [shortName, encodedTarget ? [encodedTarget] : [], {}]
          );
        };

        for (const menuPath of group.menuPaths) {
          const allGroups: GtkMenuRawGroup[] = [];
          const seenGroups = new Set<number>();
          const queue = [0, 1, 2, 3, 4];

          while (queue.length > 0) {
            const batch = queue.filter((id) => !seenGroups.has(id));
            for (const id of batch) seenGroups.add(id);
            if (batch.length === 0) break;

            const startBody = await dbusCall(
              piloti,
              busName,
              menuPath,
              "org.gtk.Menus",
              "Start",
              "au",
              [batch]
            );
            if (cancelled()) {
              void dbusCall(piloti, busName, menuPath, "org.gtk.Menus", "End", "au", [
                Array.from(seenGroups),
              ]);
              return false;
            }
            const parsed = parseGtkMenusStartResponse(startBody?.[0]);
            if (parsed.length === 0) break;
            allGroups.push(...parsed);

            for (const g of parsed) {
              for (const item of g.items) {
                if (item.section && !seenGroups.has(item.section[0])) {
                  queue.push(item.section[0]);
                }
                if (item.submenu && !seenGroups.has(item.submenu[0])) {
                  queue.push(item.submenu[0]);
                }
              }
            }
          }

          if (allGroups.length > 0) {
            const built = buildSectionsFromGtkMenus(allGroups, {
              actionsByFullName: groupActions,
              resolveAction,
              onActivate: activateAction,
            });
            if (menuPath.endsWith("/appmenu")) {
              for (const s of built.sections) {
                gtkAppMenuItems.push({
                  kind: "item",
                  id: `gtk-appmenu-${s.title}`,
                  label: s.title,
                  enabled: true,
                  submenu: s.items,
                });
              }
              gtkAppMenuItems.push(...built.appActions);
            } else {
              sections.push(...built.sections);
              gtkAppMenuItems.push(...built.appActions);
            }

            const subGroupList = Array.from(seenGroups);
            endSubscriptions.push(() => {
              void dbusCall(piloti, busName, menuPath, "org.gtk.Menus", "End", "au", [
                subGroupList,
              ]);
            });
          }
        }
      }

      if (cancelled()) return false;
      if (sections.length === 0 && gtkAppMenuItems.length === 0) return false;

      options.onUpdate({
        source: "gtk-menus",
        busName,
        sections,
        appActions:
          gtkAppMenuItems.length > 0 ? gtkAppMenuItems : desktopFallbackActions,
        cleanup: stopGtk,
      });
      return true;
    };

    const stopGtk = () => {
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = undefined;
      for (const stop of stopSignalWatches) stop();
      stopSignalWatches = [];
      for (const stop of endSubscriptions) stop();
      endSubscriptions.length = 0;
    };

    const ok = await readAndEmit();
    if (!ok) {
      stopGtk();
      return null;
    }

    const scheduleReload = () => {
      if (cancelled()) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        for (const stop of endSubscriptions) stop();
        endSubscriptions.length = 0;
        void readAndEmit();
      }, 40);
    };

    stopSignalWatches = [
      watchDbusSignal({ sender: busName, interfaceName: "org.gtk.Actions" }, (member) => {
        if (member === "Changed") scheduleReload();
      }),
      watchDbusSignal({ sender: busName, interfaceName: "org.gtk.Menus" }, (member) => {
        if (member === "Changed") scheduleReload();
      }),
    ];

    return stopGtk;
  };

  let attemptSeq = 0;

  const runAttempt = async (): Promise<boolean> => {
    const seq = ++attemptSeq;
    const isStale = () => cancelled() || seq !== attemptSeq;

    attemptCleanup?.();
    attemptCleanup = undefined;

    const x11 = await options.inspectX11Window?.();
    if (isStale()) return false;

    const effectivePid = x11?.pid ?? options.pid;
    const busNames = await resolveAppBusNames(piloti, {
      desktopId: options.desktopId,
      sandboxAppId: options.sandboxAppId,
      wmClasses: x11?.wmClasses,
      pid: effectivePid,
    });
    if (isStale()) return false;

    // 1. Direct X11 KDE/Qt AppMenu properties
    if (x11?.kdeAppMenu) {
      attemptCleanup = startDbusMenuWatch(
        x11.kdeAppMenu.busName,
        x11.kdeAppMenu.path,
        x11.windowId
      );
      return true;
    }

    // 2. Canonical AppMenu Registrar (`com.canonical.AppMenu.Registrar`)
    const regBody = await dbusCall(
      piloti,
      "com.canonical.AppMenu.Registrar",
      "/com/canonical/AppMenu/Registrar",
      "com.canonical.AppMenu.Registrar",
      "GetMenus"
    );
    if (isStale()) return false;
    const registeredMenus = parseRegistrarMenus(regBody?.[0]);
    if (registeredMenus.length > 0) {
      let matched =
        x11?.windowId !== undefined
          ? registeredMenus.find((m) => m.windowId === x11.windowId)
          : undefined;
      if (!matched) {
        const busSet = new Set(busNames);
        for (let i = registeredMenus.length - 1; i >= 0; i--) {
          if (busSet.has(registeredMenus[i]!.busName)) {
            matched = registeredMenus[i];
            break;
          }
        }
      }
      if (!matched && effectivePid) {
        for (let i = registeredMenus.length - 1; i >= 0; i--) {
          const entry = registeredMenus[i]!;
          const pidBody = await dbusCall(
            piloti,
            "org.freedesktop.DBus",
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "GetConnectionUnixProcessID",
            "s",
            [entry.busName]
          );
          if (isStale()) return false;
          if (Number(pidBody?.[0]) === effectivePid) {
            matched = entry;
            break;
          }
        }
      }
      if (matched) {
        attemptCleanup = startDbusMenuWatch(
          matched.busName,
          matched.path,
          matched.windowId
        );
        return true;
      }
    }

    // 3. Direct X11 GTK properties (`_GTK_UNIQUE_BUS_NAME`, `_GTK_MENUBAR_OBJECT_PATH`, ...)
    if (x11?.gtkMenus) {
      const menuPaths = [
        x11.gtkMenus.menubarPath,
        x11.gtkMenus.appmenuPath,
      ].filter((p): p is string => Boolean(p && p.startsWith("/")));
      if (menuPaths.length > 0) {
        const gtkStop = await loadGtkMenus(x11.gtkMenus.busName, [
          {
            menuPaths,
            paths: {
              app: x11.gtkMenus.appActionPath,
              win: x11.gtkMenus.winActionPath,
            },
          },
        ]);
        if (isStale()) {
          gtkStop?.();
          return false;
        }
        if (gtkStop) {
          attemptCleanup = gtkStop;
          return true;
        }
      }
    }

    // 4. D-Bus introspection scan across resolved bus names
    let chosen: { busName: string; exports: AppExports } | undefined;
    for (const name of busNames) {
      const exports = await scanExports(piloti, name);
      if (isStale()) return false;
      if (exports.dbusmenu || exports.menus.length > 0) {
        chosen = { busName: name, exports };
        break;
      }
      if (exports.actions.length > 0) chosen ??= { busName: name, exports };
    }
    if (!chosen) {
      emitDesktopFallbackOnly();
      return false;
    }

    const { busName, exports } = chosen;

    if (exports.dbusmenu) {
      attemptCleanup = startDbusMenuWatch(busName, exports.dbusmenu);
      return true;
    }

    if (exports.menus.length > 0) {
      const gtkStop = await loadGtkMenus(busName, groupGtkMenus(exports));
      if (isStale()) {
        gtkStop?.();
        return false;
      }
      if (gtkStop) {
        attemptCleanup = gtkStop;
        return true;
      }
    }

    // 5. Fallback to `org.gtk.Actions` (`DescribeAll`) for GTK4/Libadwaita apps
    const appPaths = gtkActionPaths(exports.actions);
    const actionsByFullName = new Map<string, GtkActionDescriptor>();
    if (appPaths.app) {
      const body = await dbusCall(
        piloti,
        busName,
        appPaths.app,
        "org.gtk.Actions",
        "DescribeAll"
      );
      for (const [k, v] of parseGtkActionsDescribeAll(body?.[0])) {
        actionsByFullName.set(`app.${k}`, v);
      }
    }
    if (isStale()) return false;

    if (actionsByFullName.size > 0) {
      const gappItems: RemoteMenuEntry[] = [];
      for (const [fullName, desc] of actionsByFullName) {
        const short = fullName.replace(/^app\./, "");
        if (
          !fullName.startsWith("app.") ||
          !desc.enabled ||
          desc.paramType !== "" ||
          SKIPPED_GAPP_ACTIONS.has(short)
        ) {
          continue;
        }
        gappItems.push({
          kind: "item",
          id: `gact:${fullName}`,
          label:
            options.desktopEntry?.actions?.find((a) => a.id === short)?.name ??
            _(formatActionTitle(short)),
          enabled: desc.enabled,
          checked: typeof desc.state === "boolean" ? desc.state : undefined,
          toggleKind: typeof desc.state === "boolean" ? "checkmark" : undefined,
          activate: () => {
            if (!appPaths.app) return;
            void dbusCall(
              piloti,
              busName,
              appPaths.app,
              "org.gtk.Actions",
              "Activate",
              "sava{sv}",
              [short, [], {}]
            );
          },
        });
      }

      const seenLabels = new Set(
        gappItems.map((i) => (i.kind === "item" ? i.label.toLowerCase() : ""))
      );
      const merged = [
        ...gappItems,
        ...desktopFallbackActions.filter(
          (d) => d.kind !== "item" || !seenLabels.has(d.label.toLowerCase())
        ),
      ];

      if (merged.length > 0 && !isStale()) {
        options.onUpdate({
          source: "gtk-actions",
          busName,
          sections: [],
          appActions: merged,
          cleanup: () => {},
        });
        return false;
      }
    }

    emitDesktopFallbackOnly();
    return false;
  };

  const foundFullMenu = await runAttempt();
  if (!foundFullMenu && !cancelled()) {
    // Watch for late WindowRegistered signals + bounded retries for slow startups.
    retryWatchCleanup = watchDbusSignal(
      {
        interfaceName: "com.canonical.AppMenu.Registrar",
        path: "/com/canonical/AppMenu/Registrar",
      },
      (member) => {
        if (member === "WindowRegistered" && !cancelled()) {
          void runAttempt().then((found) => {
            if (found) {
              for (const t of retryTimers) clearTimeout(t);
              retryTimers.length = 0;
              retryWatchCleanup?.();
              retryWatchCleanup = undefined;
            }
          });
        }
      }
    );

    for (const delay of [250, 900]) {
      retryTimers.push(
        setTimeout(() => {
          if (cancelled()) return;
          void runAttempt().then((found) => {
            if (found) {
              for (const t of retryTimers) clearTimeout(t);
              retryTimers.length = 0;
              retryWatchCleanup?.();
              retryWatchCleanup = undefined;
            }
          });
        }, delay)
      );
    }
  }

  return stopAll;
}

