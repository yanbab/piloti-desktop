/**
 * Which `.desktop` entries Folders' Applications lists. A user hides an entry
 * with a copy in `~/.local/share/applications` (`NoDisplay=true`: system files
 * are never edited); Piloti's and Domicile's own utility entries and the
 * duplicates of a built-in app are left out by default.
 */
import { appIdKey } from "@/core/apps/app-link";
import type { XdgDesktopEntry } from "@/core/xdg/xdg-desktop-entry";

/** Set by an override that shows an entry that is hidden by default. */
export const SHOW_IN_APPS_KEY = "X-Piloti-ShowInApps";

const exec0 = (entry: XdgDesktopEntry): string =>
  (entry.execArgv[0] ?? entry.exec?.split(/\s+/)[0] ?? "").split("/").pop() ?? "";

/** The apps folder of an app module an entry runs (`…/piloti-desktop/apps/<module>/…`). */
export const moduleOfEntry = (entry: XdgDesktopEntry): string | null =>
  entry.exec?.match(/\/piloti-desktop\/apps\/([^/\s]+)\//)?.[1] ?? null;

const group = (entry: XdgDesktopEntry) => entry.rawGroups?.["Desktop Entry"] ?? {};

/** Domicile's own entries (settings, logout…) and Piloti's session entries. */
export function isUtilityEntry(entry: XdgDesktopEntry): boolean {
  if (/^(org\.)?domicile([-._]|$)/i.test(entry.desktopId)) return true;
  if (/^domicile(-|$)/i.test(exec0(entry))) return !moduleOfEntry(entry);
  return (
    /^piloti-(login|greeter|installer)/i.test(entry.desktopId) ||
    group(entry)["X-Piloti-AppId"] === "login-screen" ||
    group(entry)["X-Piloti-AppId"] === "installer"
  );
}

/** Hidden without an override of the user's. */
export function isHiddenByDefault(entry: XdgDesktopEntry): boolean {
  if (group(entry)[SHOW_IN_APPS_KEY] === "true") return false;
  return entry.noDisplay || isUtilityEntry(entry);
}

/** Ids of the apps Piloti has built in, to recognise their other entries. */
export interface BuiltinKeys {
  ids: ReadonlySet<string>;
  names: ReadonlySet<string>;
  /** `module` ids, when they differ from the app id. */
  modules?: ReadonlySet<string>;
}

/**
 * An entry that is another door to a built-in app: its `.desktop` file
 * (`X-Piloti-AppId`), its isolated module (`Editor (module)`), or its name.
 */
export function isBuiltinDuplicate(entry: XdgDesktopEntry, builtin: BuiltinKeys): boolean {
  const piloti = group(entry)["X-Piloti-AppId"];
  if (piloti && builtin.ids.has(piloti.toLowerCase())) return true;
  const module = moduleOfEntry(entry);
  if (module && (builtin.ids.has(module.toLowerCase()) || builtin.modules?.has(module.toLowerCase()))) return true;
  return (
    builtin.ids.has(appIdKey(entry.desktopId)) ||
    builtin.names.has(entry.name.toLowerCase()) ||
    builtin.names.has(entry.name.replace(/\s*\(module\)$/i, "").toLowerCase())
  );
}

/** The text of an override: the entry with `NoDisplay` set (and its marker for a default-hidden one). */
export function overrideDesktopText(source: string, hidden: boolean, wasHiddenByDefault: boolean): string {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const set = new Map<string, string>([["NoDisplay", String(hidden)]]);
  if (!hidden && wasHiddenByDefault) set.set(SHOW_IN_APPS_KEY, "true");
  else set.set(SHOW_IN_APPS_KEY, "");
  const out: string[] = [];
  let inMain = false;
  let seenMain = false;
  const flush = () => {
    if (!inMain) return;
    for (const [key, value] of set) if (value) out.push(`${key}=${value}`);
    set.clear();
  };
  for (const line of lines) {
    const header = line.match(/^\[(.+)\]\s*$/);
    if (header) {
      flush();
      inMain = header[1] === "Desktop Entry";
      seenMain ||= inMain;
      out.push(line);
      continue;
    }
    const key = inMain ? line.match(/^([A-Za-z0-9-]+)\s*=/)?.[1] : undefined;
    if (key && set.has(key)) {
      const value = set.get(key)!;
      if (value) out.push(`${key}=${value}`);
      set.delete(key);
      continue;
    }
    out.push(line);
  }
  if (inMain) {
    // The entry is the file's last group: drop the trailing blank lines first.
    while (out.length && out[out.length - 1] === "") out.pop();
    flush();
    out.push("");
  }
  if (!seenMain) throw new Error("no [Desktop Entry] group");
  return out.join("\n");
}

/** The flatpak id of an entry from `flatpak/exports`, when it is one. */
export function flatpakIdOf(entry: XdgDesktopEntry): string | null {
  const id = group(entry)["X-Flatpak"]?.trim();
  if (id) return id;
  return /\/flatpak\/exports\/share\/applications\//.test(entry.filePath)
    ? entry.desktopId.replace(/\.desktop$/, "")
    : null;
}
