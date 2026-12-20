/** Every menu entry that can run, for the search in Help (Shift+Cmd+K). */
import type { AppDefinition } from "@/core/data/catalog";
import type { MenuBarPlan } from "@/core/menubar/app-menus";
import { cleanMenuLabel, collectRemoteMenuCommands, type MenuCommand } from "@/core/menubar/menu-commands";
import { editMenuItems, windowMenuItems, type EditMenuCommand, type WindowMenuAction, type WindowMenuState } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import type { RemoteGlobalMenu } from "@/core/xdg/xdg-app-menu";

export interface MenuCommandsContext {
  app: Pick<AppDefinition, "name" | "shortName" | "menus">;
  /** The menus the app exports, and what the bar makes of them. */
  remoteMenu: RemoteGlobalMenu | null;
  plan: Pick<MenuBarPlan, "discovered" | "hasAppSections" | "appHasEdit" | "shellEdit">;
  /** What the app says of its catalog entries. */
  menuState: Readonly<Record<string, { checked?: boolean; disabled?: boolean; hidden?: boolean } | undefined>>;
  /** The compositor has its own full screen. */
  compositor: boolean;
  /** The focused window, if any. */
  window?: WindowMenuState;
}

/** What the commands do, lent by the menu bar. */
export interface MenuCommandActions {
  appAction(actionId: string): void;
  edit(command: EditMenuCommand): void;
  window(action: WindowMenuAction): void;
  about(): void;
  aboutApp(): void;
  launch(appId: string): void;
  reload(): void;
  lock(): void;
  power(action: "suspend" | "restart" | "poweroff" | "logout"): void;
}

export function listMenuCommands(context: MenuCommandsContext, actions: MenuCommandActions): MenuCommand[] {
  const { app, remoteMenu, plan } = context;
  const out: MenuCommand[] = [];
  const add = (menu: string, label: string, run: () => void, extra?: Partial<MenuCommand>) =>
    out.push({ id: `${menu}:${label}`, label, path: [menu], run, ...extra });

  if (remoteMenu) {
    collectRemoteMenuCommands(remoteMenu.appActions, [_(app.shortName)], out);
    for (const section of remoteMenu.sections) {
      collectRemoteMenuCommands(section.items, [cleanMenuLabel(section.title)], out);
    }
  }
  if (!plan.hasAppSections) {
    for (const section of app.menus) {
      for (const item of section.items) {
        if (item.actionId === "shell:fullscreen" && context.compositor) continue;
        const state = context.menuState[item.actionId];
        if (state?.hidden) continue;
        add(_(section.title), _(item.label), () => actions.appAction(item.actionId), {
          id: `app:${item.actionId}`,
          shortcut: item.shortcut,
          checked: state?.checked ?? item.checked,
          disabled: state?.disabled ?? false,
        });
      }
    }
  }

  // The app's own Edit entries are already listed.
  if (!plan.discovered && !plan.appHasEdit) {
    for (const item of editMenuItems()) {
      // An Edit menu of the catalog has its own Select All.
      if (!item || (item.action === "selectAll" && !plan.shellEdit)) continue;
      add(_("Edit"), item.label, () => actions.edit(item.action), { shortcut: item.shortcut });
    }
  }

  if (context.window) {
    for (const item of windowMenuItems(context.window)) {
      if (!item) continue;
      const { action, label, shortcut } = item;
      add(_("Window"), label, () => actions.window(action), shortcut ? { shortcut } : {});
    }
  }

  const shell = "Piloti";
  add(shell, _("About"), actions.about);
  add(shell, _("Settings"), () => actions.launch("settings"), { shortcut: "Alt+," });
  add(shell, _("App Market"), () => actions.launch("applications"));
  add(_("Desktop"), _("Reload desktop"), actions.reload);
  add(shell, _("Lock the Screen"), actions.lock, { shortcut: "⌘L" });
  add(shell, _("Suspend…"), () => actions.power("suspend"));
  add(shell, _("Restart…"), () => actions.power("restart"));
  add(shell, _("Turn Off…"), () => actions.power("poweroff"));
  add(shell, _("Log Out…"), () => actions.power("logout"));
  add(_("Help"), _("About %s", _(app.name)), actions.aboutApp);
  return out;
}
