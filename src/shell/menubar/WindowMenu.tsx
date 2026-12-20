/** The Window menu: the focused window, those of its app, and the app's own entries. */
import * as React from "react";
import { findMatchingWebApp } from "@/core/data/web-apps";
import { getWindowMenuItems, subscribeWindowPresentation } from "@/core/windows/window-presentation";
import { windowMenuItems, type WindowMenuItem } from "@/core/menubar/shell-items";
import { _ } from "@/core/util/i18n";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { windowShortcutLabel } from "@/core/windows/window-shortcuts";
import type { RemoteMenuEntry } from "@/core/xdg/xdg-app-menu";
import { usePiloti } from "@/platform/shared/piloti";
import { toggleWebAppInstall } from "@/platform/shared/web-apps-store";
import { MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { MenubarBadge, MenubarCheckboxItem, MenubarItem, MenubarSeparator } from "@/ui/components/ui/menubar";
import { BarContent, BarMenu, BarTrigger } from "./bar-menu";
import { BAR_SECTION_ATTRIBUTE } from "./use-menu-overflow";
import { useDesktopSettings, useUpdateSettings, useWindowActions } from "@/ui/context/DesktopStateContext";
import type { MenuBarWindow } from "./menubar-state";
import { renderRemoteMenuItems } from "./remote-menu";
import { useWindowMenuAction } from "@/ui/hooks/use-window-menu-action";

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
  const { focusWindow, handleMenuAction } = useWindowActions();
  // Tabbed windows (Browser, app modules) can be switched, split and merged.
  const tabbed = Boolean(focusedWindowId?.startsWith("browser:")) && !isSingleWindowApp(focusedWindow?.appId);
  const tabCount = focusedWindow?.tabCount ?? 0;
  const canMerge = appWindows.some((w) => w.id !== focusedWindowId && w.id.startsWith("browser:"));
  const terminal = focusedWindow?.appId === "terminal";
  const windowAction = useWindowMenuAction(focusedWindowId);
  const pluginItems = React.useSyncExternalStore(
    subscribeWindowPresentation,
    getWindowMenuItems,
    getWindowMenuItems,
  );
  const visiblePluginItems = focusedWindowId
    ? pluginItems.filter((item) => item.visible?.(focusedWindowId) ?? true)
    : [];
  const renderItem = (item: WindowMenuItem | null, i: number) =>
    !item ? (
      <MenubarSeparator key={`sep-${i}`} />
    ) : item.checked !== undefined ? (
      <MenubarCheckboxItem
        key={item.action}
        checkAt="end"
        disabled={!focusedWindowId}
        checked={item.checked}
        onCheckedChange={() => windowAction(item.action)}
      >
        {item.label}
      </MenubarCheckboxItem>
    ) : (
      <MenubarItem key={item.action} disabled={!focusedWindowId} onClick={() => windowAction(item.action)}>
        {item.label}
        {item.shortcut && <MenuShortcutLabel shortcut={item.shortcut} model={model} />}
      </MenubarItem>
    );
  const items = windowMenuItems(focusedWindow ?? {});

  return (
    <BarMenu>
      <BarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{_("Window")}</BarTrigger>
      <BarContent>
        {items.map(renderItem)}
        {tabbed && (
          <>
            <MenubarSeparator />
            <MenubarItem disabled={tabCount < 2} onClick={() => handleMenuAction("tab:previous")}>
              {_("Show Previous Tab")}
              <MenuShortcutLabel shortcut={windowShortcutLabel("previous-tab", terminal) ?? ""} model={model} />
            </MenubarItem>
            <MenubarItem disabled={tabCount < 2} onClick={() => handleMenuAction("tab:next")}>
              {_("Show Next Tab")}
              <MenuShortcutLabel shortcut={windowShortcutLabel("next-tab", terminal) ?? ""} model={model} />
            </MenubarItem>
            <MenubarItem disabled={tabCount < 2} onClick={() => handleMenuAction("tab:move-to-new-window")}>
              {_("Move Tab to New Window")}
            </MenubarItem>
            <MenubarItem disabled={!canMerge} onClick={() => handleMenuAction("window:merge-all")}>
              {_("Merge All Windows")}
            </MenubarItem>
          </>
        )}
        {focusedWindow?.browserUrl && (
          <>
            <MenubarSeparator />
            <WebAppItem page={{ ...focusedWindow, browserUrl: focusedWindow.browserUrl }} />
          </>
        )}
        {appWindows.length > 0 && (
          <>
            <MenubarSeparator />
            {appWindows.map((win) => (
              <MenubarCheckboxItem
                key={win.id}
                checked={win.id === focusedWindowId}
                onClick={() => focusWindow(win.id)}
              >
                <span className="max-w-45 truncate">{win.title}</span>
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
                  checkAt="end"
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
      </BarContent>
    </BarMenu>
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
