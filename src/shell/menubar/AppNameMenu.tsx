/** The bold menu with the focused app's name; on the bare desktop, the desktop's. */
import type { AppDefinition } from "@/core/data/catalog";
import { APP_MODULES } from "@/core/data/app-modules";
import { describeMenuSource } from "@/core/menubar/app-menus";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { windowShortcutLabel } from "@/core/windows/window-shortcuts";
import { _ } from "@/core/util/i18n";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";
import { useDesktopSetting, useWindowActions } from "@/ui/context/DesktopStateContext";
import type { MenuBarWindow } from "./menubar-state";
import { renderRemoteMenuItems } from "./remote-menu";
import type { AppMenus } from "./use-app-menus";
import { useWindowMenuAction } from "@/ui/hooks/use-window-menu-action";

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
  const { launchApp, handleMenuAction } = useWindowActions();
  // An app of several windows and tabs quits whole (Ctrl+Q); any other closes its window.
  const appId = focusedWindow?.appId;
  const quitsWhole =
    Boolean(appId) && !isSingleWindowApp(appId!) && APP_MODULES.some((m) => (m.appId ?? m.id) === appId);
  const terminal = appId === "terminal";
  const windowAction = useWindowMenuAction(focusedWindowId);
  const { appActions, discovered } = menus.plan;
  const debugLine = debugMode
    ? describeMenuSource(focusedWindow, menus.remoteMenu, Boolean(menus.nativeAppId))
    : null;

  return (
    <MenubarMenu>
      <MenubarTrigger app>
        <span className="max-w-45 truncate">{_(app.shortName)}</span>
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
                {quitsWhole ? (
                  <>
                    <MenubarItem onClick={() => handleMenuAction("app:quit")}>
                      {_("Quit %s", _(app.shortName))}
                      <MenuShortcutLabel shortcut={windowShortcutLabel("quit", terminal) ?? ""} model={model} />
                    </MenubarItem>
                    <MenubarItem onClick={() => handleMenuAction("app:force-quit")}>
                      {_("Force Quit…")}
                      <MenuShortcutLabel shortcut={windowShortcutLabel("force-quit", terminal) ?? ""} model={model} />
                    </MenubarItem>
                  </>
                ) : (
                  <MenubarItem onClick={() => windowAction("close")}>
                    {_("Quit %s", _(app.shortName))}
                    <MenuShortcutLabel shortcut="Alt+W" model={model} />
                  </MenubarItem>
                )}
              </>
            )}
          </>
        )}
      </MenubarContent>
    </MenubarMenu>
  );
}
