/** The bold menu with the focused app's name; on the bare desktop, the desktop's. */
import type { AppDefinition } from "@/core/data/catalog";
import { describeMenuSource } from "@/core/menubar/app-menus";
import { _ } from "@/core/util/i18n";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";
import { useDesktopSetting, useWindowActions } from "@/ui/context/DesktopStateContext";
import type { MenuBarWindow } from "./menubar-state";
import { renderRemoteMenuItems } from "./remote-menu";
import type { AppMenus } from "./use-app-menus";
import { useWindowMenuAction } from "./use-window-menu-action";

interface AppNameMenuProps {
  app: AppDefinition;
  focusedWindow: MenuBarWindow | undefined;
  focusedWindowId: string | null | undefined;
  menus: AppMenus;
  model: "mac" | "pc";
  onAbout: (app: AppDefinition) => void;
}

export function AppNameMenu({ app, focusedWindow, focusedWindowId, menus, model, onAbout }: AppNameMenuProps) {
  const debugMode = useDesktopSetting("debugMode");
  const { launchApp } = useWindowActions();
  const windowAction = useWindowMenuAction(focusedWindowId);
  const { appActions, discovered } = menus.plan;
  const debugLine = debugMode
    ? describeMenuSource(focusedWindow, menus.remoteMenu, Boolean(menus.nativeAppId))
    : null;

  return (
    <MenubarMenu>
      <MenubarTrigger app>
        <span className="max-w-[180px] truncate">{_(app.shortName)}</span>
      </MenubarTrigger>
      <MenubarContent>
        {discovered ? (
          <>
            {debugLine && <MenubarItem disabled>{debugLine}</MenubarItem>}
            {renderRemoteMenuItems(appActions, model)}
            {!debugLine && appActions.length === 0 && <MenubarItem disabled>{_(app.name)}</MenubarItem>}
          </>
        ) : (
          <>
            <MenubarItem onClick={() => onAbout(app)}>{_("About %s", _(app.name))}</MenubarItem>
            {debugLine && <MenubarItem disabled>{debugLine}</MenubarItem>}
            {appActions.length > 0 && (
              <>
                <MenubarSeparator />
                {renderRemoteMenuItems(appActions, model)}
              </>
            )}
            {!focusedWindowId && (
              <>
                <MenubarSeparator />
                <MenubarItem
                  onClick={(e) => {
                    captureLaunchOriginFromElement(e.currentTarget);
                    launchApp("settings");
                  }}
                >
                  {_("Settings")}
                  <MenuShortcutLabel shortcut="Alt+," model={model} />
                </MenubarItem>
                <MenubarSeparator />
                {/* The shell is a web page: reloading it restarts the desktop. */}
                <MenubarItem onClick={() => window.location.reload()}>{_("Reload desktop")}</MenubarItem>
              </>
            )}
            {focusedWindowId && (
              <>
                <MenubarSeparator />
                <MenubarItem onClick={() => windowAction("close")}>
                  {_("Quit %s", _(app.shortName))}
                  <MenuShortcutLabel shortcut="Alt+W" model={model} />
                </MenubarItem>
              </>
            )}
          </>
        )}
      </MenubarContent>
    </MenubarMenu>
  );
}
