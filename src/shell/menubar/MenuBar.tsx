/**
 * The bar at the top of the screen: the system menu, the focused app's menus,
 * the workspaces, then the icons that open the Launcher and the control panel.
 * What the menus hold is decided in `core/menubar/`.
 */
import * as React from "react";
import type { AppDefinition } from "@/core/data/catalog";
import { countRender } from "@/core/util/render-stats";
import { installSelectAll } from "@/core/windows/select-all";
import { onShellEvent } from "@/core/windows/shell-events";
import { useWindowMenuState } from "@/platform/shared/app-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { Menubar } from "@/ui/components/ui/menubar";
import { useDesktopSettings, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { selectKeymap } from "@/ui/hooks/keyboard";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { AppAboutWindow } from "./AppAboutWindow";
import { AppNameMenu } from "./AppNameMenu";
import { CatalogMenus, RemoteMenus } from "./AppSectionMenus";
import { CaptureIndicators } from "./CaptureIndicators";
import { ClockMenu } from "./ClockMenu";
import { ControlPanelButton } from "./ControlPanelButton";
import { EditMenu } from "./EditMenu";
import { HelpMenu } from "./HelpMenu";
import { KeyboardMenu } from "./KeyboardMenu";
import { LauncherButton } from "./LauncherButton";
import { menuBarStateEqual, selectMenuBarState } from "./menubar-state";
import { PilotiMenu } from "./PilotiMenu";
import { PluginStatusItems, TrayItems } from "./StatusItems";
import { useAppMenus } from "./use-app-menus";
import { useEditCommand } from "./use-edit-command";
import { useKeyboardLoan } from "./use-keyboard-loan";
import { useMenuOverflow } from "./use-menu-overflow";
import { WindowMenu } from "./WindowMenu";
import { WorkspaceDots } from "./WorkspaceDots";

export const MenuBar = React.memo(function MenuBar() {
  countRender("MenuBar");
  const piloti = usePiloti();
  const { compositor } = useCapabilities();
  const settings = useDesktopSettings(["activeWorkspace", "computerModel", "keyboardLayout", "workspaceCount"]);
  const model = settings.computerModel;
  // The compositor starts on its first keymap: put back the chosen one.
  React.useEffect(() => {
    if (settings.keyboardLayout) selectKeymap(piloti, settings.keyboardLayout);
  }, [piloti, settings.keyboardLayout]);

  // Narrow slice: window drags/resizes don't change any of these fields.
  const { activeAppDef, windows, focusedWindow, focusedWindowId, overviewOpen } = useWindowManagerSelector(
    selectMenuBarState,
    menuBarStateEqual,
  );
  const { setLauncherOpen, setControlPanelOpen, toggleOverview } = useWindowActions();
  useKeyboardLoan(focusedWindowId);

  const menuState = useWindowMenuState(focusedWindowId);
  const menus = useAppMenus(focusedWindow, activeAppDef.menus);
  const { remoteMenu, plan } = menus;
  const editCommand = useEditCommand(
    // With no window focused, the menus are the desktop's.
    { desktop: activeAppDef.id === "desktop", windowId: focusedWindowId, browserUrl: focusedWindow?.browserUrl },
    menus,
  );

  const barRef = React.useRef<HTMLDivElement | null>(null);
  const shownSections = useMenuOverflow(barRef, plan.sections.map((s) => s.title));
  const catalogMenus = plan.hasAppSections ? [] : activeAppDef.menus;

  // One About window per app (Help ▸ About <App>).
  const [aboutApps, setAboutApps] = React.useState<AppDefinition[]>([]);
  const openAppAbout = React.useCallback((app: AppDefinition) => {
    setAboutApps((prev) => (prev.some((a) => a.id === app.id) ? prev : [...prev, app]));
  }, []);
  const [helpMenuOpen, setHelpMenuOpen] = React.useState(false);

  const focusedWindowIdRef = React.useRef(focusedWindowId);
  focusedWindowIdRef.current = focusedWindowId;
  React.useEffect(() => installSelectAll(() => focusedWindowIdRef.current), []);

  React.useEffect(
    () =>
      onShellEvent("piloti:dismiss-popups", () => {
        setLauncherOpen(false);
        setControlPanelOpen(false);
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      }),
    [setControlPanelOpen, setLauncherOpen],
  );

  const rightClusterRef = React.useRef<HTMLDivElement | null>(null);
  const clockRef = React.useRef<HTMLButtonElement | null>(null);

  return (
    <header className="relative z-[200] flex h-[30px] w-full shrink-0 items-stretch justify-between gap-2 px-0 text-ui-body text-ui-label select-none dark:text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 ui-material-hud" />
      <div className="flex h-full min-w-0 flex-1 items-stretch overflow-hidden">
        {/* Menus that don't fit wrap onto a hidden second row: they disappear
            whole (last ones first) instead of being cut mid-word. */}
        <Menubar ref={barRef} modal={false} className="min-w-0 flex-1 flex-wrap content-start overflow-hidden">
          {/* Flush to the top-left screen corner for Fitt's law. */}
          <PilotiMenu model={model} />
          <AppNameMenu
            app={activeAppDef}
            focusedWindow={focusedWindow}
            focusedWindowId={focusedWindowId}
            menus={menus}
            model={model}
            onAbout={openAppAbout}
          />
          {remoteMenu && plan.hasAppSections && (
            <RemoteMenus menu={remoteMenu} sections={plan.sections} shown={shownSections} model={model} />
          )}
          <CatalogMenus sections={catalogMenus.filter((s) => s.title !== "View")} menuState={menuState} model={model} />
          {plan.shellEdit && <EditMenu model={model} onCommand={editCommand} />}
          {/* View always comes after Edit. The compositor has its own full screen. */}
          <CatalogMenus
            sections={catalogMenus
              .filter((s) => s.title === "View")
              .map((s) => ({ ...s, items: s.items.filter((i) => i.actionId !== "shell:fullscreen" || !compositor) }))}
            menuState={menuState}
            model={model}
          />
          {!plan.discovered && (
            <WindowMenu
              focusedWindow={focusedWindow}
              focusedWindowId={focusedWindowId}
              appWindows={focusedWindowId ? windows.filter((w) => w.appId === activeAppDef.id) : []}
              appItems={plan.windowItems}
              model={model}
            />
          )}
          <HelpMenu
            app={activeAppDef}
            focusedWindow={focusedWindow}
            focusedWindowId={focusedWindowId}
            menus={menus}
            menuState={menuState}
            model={model}
            onEdit={editCommand}
            onAbout={openAppAbout}
            open={helpMenuOpen}
            onOpenChange={setHelpMenuOpen}
          />
        </Menubar>
      </div>

      <WorkspaceDots
        workspaceCount={settings.workspaceCount}
        activeWorkspace={settings.activeWorkspace}
        windows={windows}
        overviewOpen={overviewOpen}
        onToggle={toggleOverview}
      />

      {/* Flush to the top-right screen corner. */}
      <div
        ref={rightClusterRef}
        className="flex h-full shrink-0 items-stretch justify-end gap-0.5 md:flex-1 [&_svg]:pointer-events-none [&_svg]:shrink-0"
      >
        <CaptureIndicators />
        <PluginStatusItems />
        <TrayItems />
        <KeyboardMenu />
        <LauncherButton clusterRef={rightClusterRef} />
        <ControlPanelButton anchorRef={clockRef} />
        <ClockMenu ref={clockRef} />
      </div>

      {aboutApps.map((app, index) => (
        <AppAboutWindow
          key={app.id}
          app={app}
          index={index}
          onClose={() => setAboutApps((prev) => prev.filter((a) => a.id !== app.id))}
        />
      ))}
    </header>
  );
});
