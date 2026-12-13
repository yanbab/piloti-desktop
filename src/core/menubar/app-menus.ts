/**
 * Which menus the bar shows for the focused app: those it exports, those made
 * of its keyboard shortcuts, or those of the catalog, and which of the shell's
 * own join them.
 */
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import type { AppMenuSection } from "@/core/data/catalog";
import { cleanMenuLabel } from "@/core/menubar/menu-commands";
import { _ } from "@/core/util/i18n";
import { findShortcutMenus } from "@/core/windows/shortcut-menus";
import { splitHelpActions, type RemoteGlobalMenu, type RemoteMenuEntry, type RemoteMenuSection } from "@/core/xdg/xdg-app-menu";

/**
 * The app's own menus; without any, menus made of its keyboard shortcuts, when
 * one of `ids` (desktop id, app id) is known.
 */
export function withShortcutMenus(
  exported: RemoteGlobalMenu | null,
  ids: ReadonlyArray<string | undefined>,
  typeShortcut: (shortcut: string) => void,
): RemoteGlobalMenu | null {
  if (exported && exported.sections.length > 0) return exported;
  const known = findShortcutMenus(ids);
  if (!known) return exported;
  return {
    source: "shortcuts",
    sections: known.map(({ title, items }) => ({
      title,
      items: items.map((item, i): RemoteMenuEntry => {
        const id = `key-${title}-${i}`;
        if (!item) return { kind: "separator", id };
        const [label, shortcut] = item;
        return { kind: "item", id, label, enabled: true, shortcut, activate: () => typeShortcut(shortcut) };
      }),
    })),
    appActions: exported?.appActions ?? [],
    cleanup: () => {},
  };
}

export interface MenuBarPlan {
  /**
   * A menu discovered over D-Bus is shown as the app exports it: the shell adds
   * none of its own entries or menus to it, nor moves any.
   */
  discovered: boolean;
  /** The app's menus take the place of the catalog's. */
  hasAppSections: boolean;
  /** The app's menus in the bar. */
  sections: RemoteMenuSection[];
  /** The app's Help menu: its entries join the shell's. */
  helpSection?: RemoteMenuSection;
  /** The app's entries for the shell's Help menu: its own Help menu, then its actions. */
  helpItems: RemoteMenuEntry[];
  /** The app's entries for the shell's Window menu. */
  windowItems?: RemoteMenuEntry[];
  /** The app's loose actions, for the menu with its name. */
  appActions: RemoteMenuEntry[];
  /** The app exports an Edit menu. */
  appHasEdit: boolean;
  /** The shell's Edit menu shows: the app has none, its own or the catalog's. */
  shellEdit: boolean;
}

const hasTitle = (names: readonly string[]) => (section: RemoteMenuSection) =>
  names.includes(cleanMenuLabel(section.title).toLowerCase());

/** Edit, Window and Help come once: the app's own replaces or joins the shell's. */
export function planMenuBar(menu: RemoteGlobalMenu | null, catalogMenus: readonly AppMenuSection[]): MenuBarPlan {
  const isEdit = hasTitle(["edit", "édition", "éditer", "editer", "editar", _("Edit").toLowerCase()]);
  const isHelp = hasTitle(["help", "aide", "ayuda", _("Help").toLowerCase()]);
  const isWindow = hasTitle(["window", "fenêtre", "ventana", _("Window").toLowerCase()]);

  const all = menu?.sections ?? [];
  const hasAppSections = all.length > 0;
  const discovered = hasAppSections && menu?.source !== "shortcuts";
  const appHasEdit = all.some(isEdit);
  const helpSection = all.find(isHelp);
  const loose = menu?.appActions ?? [];
  const { app, help } = splitHelpActions(loose);
  return {
    discovered,
    hasAppSections,
    sections: discovered ? all : all.filter((s) => !isHelp(s) && !isWindow(s)),
    helpSection,
    helpItems: [...(helpSection?.items ?? []), ...help],
    windowItems: all.find(isWindow)?.items,
    // Without the separators that would start or end the menu.
    appActions: discovered
      ? loose.filter((entry, i) => entry.kind !== "separator" || (i > 0 && i < loose.length - 1))
      : app,
    appHasEdit,
    shellEdit: !discovered && (hasAppSections ? !appHasEdit : !catalogMenus.some((m) => m.title === "Edit")),
  };
}

/** Tells the app that one of its menus opens, so that it fills it. */
export function announceSection(menu: RemoteGlobalMenu | null, section: RemoteMenuSection | undefined): void {
  if (menu && section) menu.aboutToShowSection?.(menu.sections.indexOf(section));
}

/** With debug on: what kind of window this is, and where its menus come from. */
export function describeMenuSource(
  window: { waylandAppId?: string; browserUrl?: string } | undefined,
  menu: RemoteGlobalMenu | null,
  native: boolean,
): string {
  const kind = !window
    ? "Desktop"
    : window.waylandAppId
      ? "Wayland"
      : resolveAppModuleByUrl(window.browserUrl)
        ? "App module"
        : window.browserUrl
          ? "Web view"
          : "Shell";
  const source = menu
    ? `${menu.source}${menu.busName ? ` (${menu.busName})` : ""}`
    : native
      ? "generic"
      : "piloti";
  return `${kind} · ${source}`;
}
