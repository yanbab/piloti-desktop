/** The Window menu: the focused window, those of its app, and the app's own entries. */
import * as React from "react";
import { findMatchingWebApp } from "@/core/data/web-apps";
import { getWindowMenuItems, subscribeWindowPresentation } from "@/core/windows/window-presentation";
import { windowMenuItems, type ShellMenuItem, type WindowMenuAction } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import type { RemoteMenuEntry } from "@/core/xdg/xdg-app-menu";
import { usePiloti } from "@/platform/shared/piloti";
import { toggleWebAppInstall } from "@/platform/shared/web-apps-store";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarBadge, MenubarCheckboxItem, MenubarContent, MenubarItem, MenubarMenu, MenubarSeparator, MenubarTrigger } from "@/ui/components/ui/menubar";
import { useDesktopSettings, useUpdateSettings, useWindowActions } from "@/ui/context/DesktopStateContext";
import type { MenuBarWindow } from "./menubar-state";
import { renderRemoteMenuItems } from "./remote-menu";
import { useWindowMenuAction } from "./use-window-menu-action";

interface WindowMenuProps {
  focusedWindow: MenuBarWindow | undefined;
  focusedWindowId: string | null | undefined;
  /** The windows of the focused app. */
  appWindows: readonly { id: string; title: string; minimized: boolean }[];
  /** The entries of the app's own Window menu. */
  appItems: readonly RemoteMenuEntry[] | undefined;
  model: "mac" | "pc";
}

export function WindowMenu({ focusedWindow, focusedWindowId, appWindows, appItems, model }: WindowMenuProps) {
  const { focusWindow } = useWindowActions();
  const windowAction = useWindowMenuAction(focusedWindowId);
  const pluginItems = React.useSyncExternalStore(
    subscribeWindowPresentation,
    getWindowMenuItems,
    getWindowMenuItems,
  );
  const visiblePluginItems = focusedWindowId
    ? pluginItems.filter((item) => item.visible?.(focusedWindowId) ?? true)
    : [];
  const renderItem = ({ action, label, shortcut }: ShellMenuItem<WindowMenuAction>) => (
    <MenubarItem key={action} disabled={!focusedWindowId} onClick={() => windowAction(action)}>
      {label}
      <MenuShortcutLabel shortcut={shortcut} model={model} />
    </MenubarItem>
  );
  const items = windowMenuItems(focusedWindow?.maximized);

  return (
    <MenubarMenu>
      <MenubarTrigger>{_("Window")}</MenubarTrigger>
      <MenubarContent>
        {items.filter((item) => item.action !== "close").map(renderItem)}
        {focusedWindow?.browserUrl && (
          <>
            <MenubarSeparator />
            <WebAppItem page={{ ...focusedWindow, browserUrl: focusedWindow.browserUrl }} />
          </>
        )}
        <MenubarSeparator />
        {items.filter((item) => item.action === "close").map(renderItem)}
        {appWindows.length > 0 && (
          <>
            <MenubarSeparator />
            {appWindows.map((win) => (
              <MenubarCheckboxItem
                key={win.id}
                checked={win.id === focusedWindowId}
                onClick={() => focusWindow(win.id)}
              >
                <span className="max-w-[180px] truncate">{win.title}</span>
                {win.minimized && <MenubarBadge>{_("Min")}</MenubarBadge>}
              </MenubarCheckboxItem>
            ))}
          </>
        )}
        {appItems && (
          <>
            <MenubarSeparator />
            {renderRemoteMenuItems(appItems, model)}
          </>
        )}
        {focusedWindowId && visiblePluginItems.length > 0 && (
          <>
            <MenubarSeparator />
            {visiblePluginItems.map((item) =>
              item.checked ? (
                <MenubarCheckboxItem
                  key={item.id}
                  checked={item.checked(focusedWindowId)}
                  onCheckedChange={() => item.onSelect(focusedWindowId)}
                >
                  {_(item.label)}
                </MenubarCheckboxItem>
              ) : (
                <MenubarItem key={item.id} onClick={() => item.onSelect(focusedWindowId)}>
                  {_(item.label)}
                </MenubarItem>
              ),
            )}
          </>
        )}
      </MenubarContent>
    </MenubarMenu>
  );
}

/** Installs the page as an app, or removes it. */
function WebAppItem({ page }: { page: Pick<MenuBarWindow, "title" | "iconUrl"> & { browserUrl: string } }) {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["installedWebApps", "pinnedAppIds"]);
  const updateSettings = useUpdateSettings();
  const installedWebApps = settings.installedWebApps ?? [];
  return (
    <MenubarItem
      onClick={() =>
        toggleWebAppInstall({
          piloti,
          installedWebApps,
          pinnedAppIds: settings.pinnedAppIds,
          updateSettings,
          url: page.browserUrl,
          title: page.title,
          iconUrl: page.iconUrl,
        })
      }
    >
      {findMatchingWebApp(page.browserUrl, installedWebApps) ? _("Remove Web App") : _("Install Web App")}
    </MenubarItem>
  );
}
