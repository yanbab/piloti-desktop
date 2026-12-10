import { showsTabBarFor } from "@/core/windows/tab-bar";
import * as React from "react";
import { WindowMenuButton } from "@/ui/components/elements/WindowMenuButton";
import { useBrowserTabMenu } from "@/shell/windows/browser-tab-page";
import {
  useWindowActions,
  useWindowManagerSelector,
  type DesktopWindowInstance,
} from "@/ui/context/DesktopStateContext";
import type { BrowserTab } from "@/ui/context/WindowsContext";
import { BrowserTabBar } from "./BrowserTabBar";
import { cn } from "@/core/util/utils";
import { BrowserNewTabButton } from "@/shell/windows/BrowserNewTabButton";
import { WindowControls, WindowTitlebar } from "@/ui/components/ui/window";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { HeaderEdgesContext, useAppChrome } from "@/ui/components/elements/app-chrome";
import { WebViewSurface } from "@/shell/windows/WebViewSurface";
import { AppModuleSurface } from "@/shell/windows/AppModuleSurface";
import { IsolatedAppFrame } from "@/shell/windows/IsolatedAppFrame";
import { DEMO_APP_URL_PREFIX, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { followTornTab, TEAR_GRAB_Y } from "@/shell/windows/browser-tab-tear";
import { BROWSER_TAB_RELOAD_EVENT } from "@/shell/windows/browser-shortcuts";
import { TAB_APP_ATTR, TAB_DROP_ATTR } from "@/shell/windows/browser-tab-drop";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { SurfaceSlot } from "@/shell/windows/surface-host";

/** A web window's tabs (a single page is one tab). */
export function browserTabsOf(win: DesktopWindowInstance): BrowserTab[] {
  return (
    win.browserTabs ?? [
      {
        id: win.browserWindowId!,
        url: win.browserUrl ?? "",
        title: win.title,
        iconUrl: win.iconUrl,
        ...(win.browserIsApp ? { isApp: true } : {}),
      },
    ]
  );
}

/** The view of a tab: rendered once (`surface-host.tsx`), so it survives moving to another window. */
export const browserTabSurfaceId = (tabId: string) => `browser-tab:${tabId}`;

/** What a tab shows: a page, or an app module with the tab bar on top. */
export function BrowserTabContent({
  win,
  tab,
  tabbed,
  darkReaderEnabled,
  onToggleDarkReader,
}: {
  win: DesktopWindowInstance;
  tab: BrowserTab;
  tabbed: boolean;
  darkReaderEnabled: boolean;
  onToggleDarkReader: () => void;
}) {
  const active = tab.id === win.browserWindowId;
  const { setBrowserTitle, closeBrowserTab } = useWindowManagerSelector((wm) => ({
    setBrowserTitle: wm.setBrowserTitle,
    closeBrowserTab: wm.closeBrowserTab,
  }));
  const isCsd = useAppChrome().decorations === "client";
  const demoMod =
    tab.isApp && tab.url.startsWith(DEMO_APP_URL_PREFIX)
      ? resolveAppModuleByUrl(tab.url)
      : undefined;
  return (
    <HeaderEdgesContext.Provider value={tabbed ? "none" : "both"}>
      {demoMod ? (
        !tabbed && !demoMod.csd ? (
          <div className="relative flex h-full w-full flex-1 flex-col overflow-hidden bg-ui-window">
            <HeaderBar>
              <HeaderBar.Title>{tab.title}</HeaderBar.Title>
            </HeaderBar>
            <div className="min-h-0 flex-1">
              <IsolatedAppFrame
                appId={demoMod.id}
                windowId={win.id}
                title={tab.title}
                isCsd={false}
                active={active}
                onTitleChange={(t) => setBrowserTitle(tab.id, t)}
                onClose={() => closeBrowserTab(win.id, tab.id)}
              />
            </div>
          </div>
        ) : (
          <IsolatedAppFrame
            appId={demoMod.id}
            windowId={win.id}
            title={tab.title}
            isCsd={!tabbed && isCsd && demoMod.csd}
            active={active}
            onTitleChange={(t) => setBrowserTitle(tab.id, t)}
            onClose={() => closeBrowserTab(win.id, tab.id)}
          />
        )
      ) : tab.isApp && tab.url.startsWith("domicile://app-") ? (
        // An app module as a tab: its own frame, the tab bar on top.
        <AppModuleSurface
          win={{
            ...win,
            browserWindowId: tab.id,
            browserUrl: tab.url,
            browserIsApp: true,
            title: tab.title,
            iconUrl: tab.iconUrl,
          }}
          tabbed={tabbed}
        />
      ) : (
        <WebViewSurface
          win={
            active
              ? win
              : {
                ...win,
                browserWindowId: tab.id,
                browserUrl: tab.url,
                title: tab.title,
                iconUrl: tab.iconUrl,
              }
          }
          active={active}
          tabbed={tabbed}
          darkReaderEnabled={darkReaderEnabled}
          onToggleDarkReader={onToggleDarkReader}
        />
      )}
    </HeaderEdgesContext.Provider>
  );
}

/**
 * A web window and its tabs. Every tab keeps its page mounted (switching never
 * reloads it); only the active one is shown. The tab bar appears from two
 * tabs on, under the toolbar (Safari).
 */
export function BrowserTabsSurface({ win }: { win: DesktopWindowInstance }) {
  const {
    selectBrowserTab,
    closeBrowserTab,
    reorderBrowserTabs,
    detachBrowserTab,
    moveBrowserTab,
    pinBrowserTab,
    openBrowserTab,
    openModuleTab,
  } = useWindowManagerSelector((wm) => ({
    selectBrowserTab: wm.selectBrowserTab,
    closeBrowserTab: wm.closeBrowserTab,
    reorderBrowserTabs: wm.reorderBrowserTabs,
    detachBrowserTab: wm.detachBrowserTab,
    moveBrowserTab: wm.moveBrowserTab,
    pinBrowserTab: wm.pinBrowserTab,
    openBrowserTab: wm.openBrowserTab,
    openModuleTab: wm.openModuleTab,
  }));
  const { updateWindowGeometry } = useWindowActions();
  const tabs = browserTabsOf(win);
  const showTabBar = showsTabBarFor(tabs.length, win.appId);
  // The tab bar is the window's titlebar (Chrome): window
  // controls and drag strip stay put whatever the tab; each tab keeps its own
  // header below, without window controls.
  const client = useAppChrome().decorations === "client";
  // The window menu moves up here, with the selected page's items.
  const pageMenu = useBrowserTabMenu(win.browserWindowId);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  // A tab pulled off the bar: a window of its own, under the pointer, that
  // follows it until release.
  const geometryRef = React.useRef(updateWindowGeometry);
  geometryRef.current = updateWindowGeometry;
  const moveRef = React.useRef(moveBrowserTab);
  moveRef.current = moveBrowserTab;
  const tearOff = (tabId: string, pointer: { clientX: number; clientY: number }) => {
    const rect = containerRef.current
      ?.closest<HTMLElement>("[data-window-id]")
      ?.getBoundingClientRect();
    if (!rect || win.maximized) {
      detachBrowserTab(win.id, tabId);
      return;
    }
    // Window positions are offsets from the desktop's origin.
    const originX = rect.left - win.position.x;
    const originY = rect.top - win.position.y;
    const grabX = Math.min(Math.max(pointer.clientX - rect.left, 80), rect.width - 80);
    const at = {
      x: Math.round(pointer.clientX - grabX - originX),
      y: Math.round(pointer.clientY - TEAR_GRAB_Y - originY),
    };
    const newId = detachBrowserTab(win.id, tabId, at);
    if (!newId) return;
    // Committed on release, when the new window is in the latest state.
    followTornTab(
      newId,
      at,
      pointer,
      (position) => geometryRef.current(newId, { position }),
      grabX,
      // Dropped on another window of the same app: it joins its tabs.
      !isSingleWindowApp(win.appId)
        ? ({ windowId, index }) => moveRef.current(newId, tabId, windowId, index)
        : undefined,
      win.appId
    );
  };
  const acceptsTabs = !isSingleWindowApp(win.appId);
  return (
    <div
      ref={containerRef}
      {...(acceptsTabs ? { [TAB_DROP_ATTR]: win.id, [TAB_APP_ATTR]: win.appId } : {})}
      className="relative flex h-full w-full flex-1 flex-col overflow-hidden"
    >
      <WindowTitlebar
        data-slot="browser-tab-titlebar"
        data-window-drag-region={client ? "" : undefined}
        hidden={!showTabBar}
        className={cn(
          "h-9 min-h-0 shrink-0 items-stretch gap-0 border-b border-ui-separator bg-black/5 px-0 dark:bg-white/4",
          showTabBar ? "flex" : "hidden",
          !client && "rounded-none"
        )}
      >
        {client && (
          // The padding around the buttons drags the window; it is the header bar's, so
          // the buttons stay in place when the tab bar appears.
          // The window menu sits there too, opposite the close button, as in a header bar.
          <div className="hidden shrink-0 items-center gap-1.5 border-r border-ui-separator px-[9px] has-[[data-slot=window-controls],[data-window-menu]]:flex">
            <WindowControls side="left" data-window-no-drag />
            <WindowMenuButton side="left" windowId={win.id} extraItems={pageMenu ?? undefined} />
          </div>
        )}
      <BrowserTabBar
        hidden={!showTabBar}
        tabs={tabs}
        activeId={win.browserWindowId}
        onSelect={(id) => selectBrowserTab(win.id, id)}
        onClose={(id) => closeBrowserTab(win.id, id)}
        onReorder={(ids) => reorderBrowserTabs(win.id, ids)}
        onDetach={(id) => detachBrowserTab(win.id, id)}
        onTearOff={tearOff}
        onDuplicate={(id) => {
          const tab = tabs.find((t) => t.id === id);
          const mod = resolveAppModuleByUrl(tab?.url);
          if (mod) openModuleTab(win.id, mod.id);
          else if (tab?.url) openBrowserTab(win.id, tab.url);
        }}
        onReload={(id) => window.dispatchEvent(new CustomEvent(BROWSER_TAB_RELOAD_EVENT, { detail: { tabId: id } }))}
        onCloseOthers={(id) => {
          if (win.browserWindowId !== id) selectBrowserTab(win.id, id);
          for (const t of tabs) if (t.id !== id && !t.pinned) closeBrowserTab(win.id, t.id);
        }}
        onCloseToRight={(id) => {
          const at = tabs.findIndex((t) => t.id === id);
          const right = tabs.slice(at + 1).filter((t) => !t.pinned);
          if (right.some((t) => t.id === win.browserWindowId)) selectBrowserTab(win.id, id);
          for (const t of right) closeBrowserTab(win.id, t.id);
        }}
        onPin={(id, pinned) => pinBrowserTab(win.id, id, pinned)}
        trailing={
          <BrowserNewTabButton windowId={win.id} appId={win.appId} className="px-1.5" compact />
        }
      />
        {client && (
          // The padding around the buttons drags the window; it is the header bar's, so
          // the buttons stay in place when the tab bar appears.
          <div className="hidden shrink-0 items-center gap-1.5 px-[9px] has-[[data-slot=window-controls],[data-window-menu]]:flex">
            <WindowMenuButton side="right" windowId={win.id} extraItems={pageMenu ?? undefined} />
            <WindowControls side="right" data-window-no-drag />
          </div>
        )}
      </WindowTitlebar>
      <div className="relative min-h-0 w-full flex-1">
      {tabs.map((tab) => {
        const active = tab.id === win.browserWindowId;
        return (
          <div
            key={tab.id}
            data-active-tab={active || undefined}
            aria-hidden={!active || undefined}
            className={cn(
              "absolute inset-0 flex",
              !active && "invisible pointer-events-none"
            )}
          >
            {/* The tab's view is rendered by the window manager (`BrowserTabContent`). */}
            <SurfaceSlot surfaceId={browserTabSurfaceId(tab.id)} className="flex h-full w-full" />
          </div>
        );
      })}
      </div>
    </div>
  );
}
