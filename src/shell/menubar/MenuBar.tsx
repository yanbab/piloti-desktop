/**
 * The bar at the top of the screen: the system menu, the focused app's menus,
 * the workspaces, then the icons that open the Launcher and the control panel.
 * What the menus hold is decided in `core/menubar/`.
 */
import { useMenuBarPull } from "@/shell/back-screen/use-menubar-pull";
import * as React from "react";
import type { AppDefinition } from "@/core/data/catalog";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { countRender } from "@/core/util/render-stats";
import { installSelectAll } from "@/core/windows/select-all";
import { onShellEvent } from "@/core/windows/shell-events";
import { useWindowMenuState } from "@/platform/shared/app-bridge";
import { usePiloti } from "@/platform/shared/piloti";
import { Menubar, MenubarContent, MenubarMenu, MenubarTrigger } from "@/ui/components/ui/menubar";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { ChevronsRightIcon } from "lucide-react";
import { splitMenus } from "@/core/windows/menu-overflow";
import { useDesktopSettings, useUpdateSettings, useWindowActions, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { workspaceAt } from "@/core/windows/workspaces";
import { selectKeymap } from "@/ui/hooks/keyboard";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { AppAboutWindow } from "./AppAboutWindow";
import { AppNameMenu } from "./AppNameMenu";
import { CatalogSectionMenu, RemoteSectionMenu } from "./AppSectionMenus";
import { OverflowScope } from "./bar-menu";
import { CaptureIndicators } from "./CaptureIndicators";
import { ControlPanelButton } from "./ControlPanelButton";
import { EditMenu } from "./EditMenu";
import { ForceQuitConfirm } from "./ForceQuitConfirm";
import { HelpMenu } from "./HelpMenu";
import { KeyboardMenu } from "./KeyboardMenu";
import { LauncherButton } from "./LauncherButton";
import { menuBarStateEqual, selectMenuBarState } from "./menubar-state";
import { PilotiMenu } from "./PilotiMenu";
import { PluginStatusItems, TrayItems } from "./StatusItems";
import { useAppMenus } from "./use-app-menus";
import { useEditCommand } from "./use-edit-command";
import { useKeyboardLoan } from "./use-keyboard-loan";
import { BAR_OVERFLOW_ATTRIBUTE, useMenuOverflow } from "./use-menu-overflow";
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
  const updateSettings = useUpdateSettings();
  const { activeWorkspace, workspaceCount } = settings;
  const switchWorkspace = React.useCallback(
    (delta: -1 | 1) => {
      const next = workspaceAt(activeWorkspace + delta, workspaceCount);
      if (next !== activeWorkspace) updateSettings({ activeWorkspace: next });
    },
    [activeWorkspace, workspaceCount, updateSettings],
  );
  useKeyboardLoan(focusedWindowId);

  const menuState = useWindowMenuState(focusedWindowId);
  const menus = useAppMenus(focusedWindow, activeAppDef.menus);
  const { remoteMenu, plan } = menus;
  const editCommand = useEditCommand(
    // With no window focused, the menus are the desktop's.
    { desktop: activeAppDef.id === "desktop", windowId: focusedWindowId, browserUrl: focusedWindow?.browserUrl },
    menus,
  );

  const headerRef = React.useRef<HTMLElement | null>(null);
  const pull = useMenuBarPull(headerRef);
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const catalogMenus = plan.hasAppSections ? [] : activeAppDef.menus;
  const viewMenus = catalogMenus
    .filter((x) => x.title === "View")
    .map((x) => ({ ...x, items: x.items.filter((i) => i.actionId !== "shell:fullscreen" || !compositor) }));
  // Every menu after the app's name, in order: a bar too narrow loses them from the END.
  const entries: { id: string; title: string }[] = [
    ...(remoteMenu && plan.hasAppSections
      ? plan.sections.map((x, i) => ({ id: `remote:${i}`, title: x.title }))
      : catalogMenus.filter((x) => x.title !== "View").map((x) => ({ id: `catalog:${x.title}`, title: _(x.title) }))),
    ...(plan.shellEdit ? [{ id: "edit", title: _("Edit") }] : []),
    ...viewMenus.map((x) => ({ id: `view:${x.title}`, title: _(x.title) })),
    ...(plan.discovered ? [] : [{ id: "window", title: _("Window") }, { id: "help", title: _("Help") }]),
  ];
  const shownCount = useMenuOverflow(
    barRef,
    entries.map((e) => e.title),
  );
  const { visible, hidden } = splitMenus(entries, shownCount);
  const hiddenIds = new Set(hidden.map((e) => e.id));

  // One About window per app (Help ▸ About <App>).
  const [aboutApps, setAboutApps] = React.useState<{ app: AppDefinition; asked: number }[]>([]);
  const openAppAbout = React.useCallback((app: AppDefinition) => {
    const entry = { app, asked: performance.now() };
    setAboutApps((prev) =>
      prev.some((a) => a.app.id === app.id) ? prev.map((a) => (a.app.id === app.id ? entry : a)) : [...prev, entry],
    );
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

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const active = document.activeElement;
      const inEmptyBarSearch =
        active instanceof HTMLInputElement &&
        active.value === "" &&
        Boolean(active.closest('[data-menu="launcher"], [data-slot="menubar-content"]'));
      if (
        !inEmptyBarSearch &&
        (active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement ||
          (active instanceof HTMLElement && active.isContentEditable))
      ) {
        return;
      }
      if (active instanceof Element) {
        if (e.key === "ArrowRight" && active.getAttribute("aria-haspopup") === "menu" && active.closest("[data-slot='menubar-content']")) {
          return;
        }
        if (e.key === "ArrowLeft" && active.closest("[data-slot='dropdown-menu-sub-content'], [data-slot='menubar-sub-content']")) {
          return;
        }
      }
      const header = headerRef.current;
      const bar = barRef.current;
      const right = rightClusterRef.current;
      if (!header || !bar || !right) return;
      const barTop = bar.getBoundingClientRect().top;
      const leftTriggers = Array.from(bar.querySelectorAll<HTMLElement>('[data-slot="menubar-trigger"]')).filter(
        (el) => el.getBoundingClientRect().top < barTop + 28,
      );
      const rightTriggers = Array.from(right.querySelectorAll<HTMLElement>('[data-menubar-nav]'));
      const triggers = [...leftTriggers, ...rightTriggers];
      if (triggers.length === 0) return;

      const openPopup = document.querySelector<HTMLElement>(
        '[data-slot="menubar-content"], [data-menu="launcher"], [data-menu="control-panel"], [data-menu="clock"]',
      );
      const openTrigger = triggers.find((el) => el.hasAttribute("data-popup-open"));
      const focusedTrigger = active instanceof HTMLElement ? triggers.find((el) => el === active) : undefined;
      const inBarPopup =
        openPopup !== null &&
        active instanceof Element &&
        (openPopup.contains(active) || header.contains(active));
      const currentTrigger = focusedTrigger ?? (inBarPopup || openTrigger ? openTrigger : undefined);
      if (!currentTrigger) return;

      const idx = triggers.indexOf(currentTrigger);
      if (idx === -1) return;
      const delta = e.key === "ArrowRight" ? 1 : -1;
      const inLeft = idx < leftTriggers.length;
      const nextIdx = (idx + delta + triggers.length) % triggers.length;
      const nextInLeft = nextIdx < leftTriggers.length;
      // Let Base UI Menubar handle moves that stay within the left Menubar.
      if (inLeft && nextInLeft && !(idx === 0 && delta === -1) && !(idx === leftTriggers.length - 1 && delta === 1)) {
        return;
      }

      e.preventDefault();
      e.stopPropagation();
      const target = triggers[nextIdx]!;
      const hasOpen = Boolean(openTrigger || openPopup);
      target.focus({ preventScroll: true });
      if (hasOpen) target.click();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);

  const renderHelp = (placement: "bar" | "floating" | "overflow") => (
    <HelpMenu
      key={`help-${placement}`}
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
      placement={placement}
    />
  );
  const renderEntry = (id: string, inOverflow = false) => {
    const [kind, name] = [id.split(":")[0], id.slice(id.indexOf(":") + 1)];
    switch (kind) {
      case "remote":
        return remoteMenu ? (
          <RemoteSectionMenu key={id} menu={remoteMenu} section={plan.sections[Number(name)]!} model={model} />
        ) : null;
      case "catalog":
        return (
          <CatalogSectionMenu key={id} section={catalogMenus.find((x) => x.title === name)!} menuState={menuState} model={model} />
        );
      case "view":
        return <CatalogSectionMenu key={id} section={viewMenus.find((x) => x.title === name)!} menuState={menuState} model={model} />;
      case "edit":
        return <EditMenu key={id} model={model} onCommand={editCommand} />;
      case "window":
        return (
          <WindowMenu
            key={id}
            focusedWindow={focusedWindow}
            focusedWindowId={focusedWindowId}
            appWindows={focusedWindowId ? windows.filter((w) => w.appId === activeAppDef.id) : []}
            appItems={plan.windowItems}
            model={model}
          />
        );
      default:
        return renderHelp(inOverflow ? "overflow" : "bar");
    }
  };

  return (
    <header
      ref={headerRef}
      onPointerDown={pull.onPointerDown}
      onDoubleClick={pull.onDoubleClick}
      className={cn(
        "relative z-200 flex h-7.5 w-full shrink-0 items-stretch justify-between gap-2 px-0 text-ui-body text-ui-label select-none dark:text-white",
        // The bar is the edge of the screen above it.
        pull.pullable && "cursor-grab",
      )}
    >
      {/* One surface for the bar and the Overview's workspaces strip: it waits above
          the screen, and slides down with the windows so the bar seems to grow. */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 -top-28 bottom-0 -z-10 ui-material-hud transition-[translate] duration-(--fx-duration-scale) ease-(--fx-ease-settle)",
          overviewOpen && "translate-y-28 starting:translate-y-0",
        )}
      />
      <ForceQuitConfirm />
      <div className="flex h-full min-w-0 flex-1 items-stretch overflow-hidden">
        {/* Menus that don't fit wrap onto a hidden second row: they disappear
            whole (last ones first) instead of being cut mid-word. */}
        <Menubar ref={barRef} modal={false} className="relative min-w-0 flex-1 flex-wrap content-start overflow-hidden">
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
          {visible.map((e) => renderEntry(e.id))}
          {hidden.length > 0 && (
            <MenubarMenu>
              <MenubarTrigger aria-label={_("More menus")} {...{ [BAR_OVERFLOW_ATTRIBUTE]: true }}>
                <SymbolicIcon name="view-more-horizontal" fallback={ChevronsRightIcon} />
              </MenubarTrigger>
              <MenubarContent>
                <OverflowScope>{hidden.map((e) => renderEntry(e.id, true))}</OverflowScope>
              </MenubarContent>
            </MenubarMenu>
          )}
          {/* Cut from the bar, or discovered: the command search still opens from here. */}
          {(plan.discovered || hiddenIds.has("help")) && renderHelp("floating")}
        </Menubar>
      </div>

      <WorkspaceDots
        workspaceCount={settings.workspaceCount}
        activeWorkspace={settings.activeWorkspace}
        windows={windows}
        overviewOpen={overviewOpen}
        onToggle={toggleOverview}
        onSwitch={switchWorkspace}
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
        <ControlPanelButton />
      </div>

      {aboutApps.map(({ app, asked }, index) => (
        <AppAboutWindow
          key={app.id}
          app={app}
          asked={asked}
          index={index}
          onClose={() => setAboutApps((prev) => prev.filter((a) => a.app.id !== app.id))}
        />
      ))}
    </header>
  );
});
