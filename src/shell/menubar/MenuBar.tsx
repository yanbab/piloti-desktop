import { WEBVIEW_GUEST_FOCUS_EVENT } from "@domicile-desktop/sdk/webview-element";
import { dismissOpenPopups } from "@/shell/windows/dismiss-popups";
import { watchPopupLayer } from "@/ui/hooks/popup-layer";
import { runEditCommand } from "@/ui/edit/edit-commands";
import { redoFileOperation, undoFileOperation } from "@/platform/shared/fs-undo";
import type { AppDefinition } from "@/core/data/catalog";
import { AppAboutWindow } from "./AppAboutWindow";
import * as React from "react";
import { emitShellEvent, onShellEvent } from "@/core/windows/shell-events";
import { countRender } from "@/core/util/render-stats";
import { usePiloti } from "@/platform/shared/piloti";
import { useWatch } from "@domicile-desktop/react/use-watch";
import { useCaptureActivity } from "@/shell/menubar/capture-activity";
import { CapturingKind } from "@domicile-desktop/sdk/portal";
import { BatteryChargingIcon, BatteryIcon, BatteryLowIcon, BellIcon, BellOffIcon, BluetoothIcon, BluetoothOffIcon, ChevronsRightIcon, PauseIcon, PlayIcon, LayoutGridIcon, SquareIcon, WifiOffIcon } from "lucide-react";
import { SoundVolumeIcon } from "@/ui/components/elements/SoundVolumeIcon";
import { WifiSignalIcon } from "@/ui/components/elements/WifiSignalIcon";
import { SymbolicIcon } from "@/ui/components/ui/symbolic-icon";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { findMatchingWebApp } from "@/core/data/web-apps";
import { toggleWebAppInstall } from "@/platform/shared/web-apps-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/ui/components/ui/dropdown-menu";
import {
  Menubar,
  MenubarBadge,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator, MenubarSub,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarTrigger
} from "@/ui/components/ui/menubar";
import {
  useApps,
  useSystemActions,
  useSystemBackendsSelector,
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings, useUpdateSettings
} from "@/ui/context/DesktopStateContext";
import { shallowEqual } from "@/ui/context/windows/window-manager-store";
import { matchXdgEntryForWaylandWindow } from "xdg-desktop-entry";
import { _, getLocale } from "@/core/util/i18n";
import { useWindowMenuState } from "@/platform/shared/app-bridge";
import { useAltKey } from "@/ui/hooks/use-alt-key";
import {
  discoverRemoteGlobalMenu,
  splitHelpActions,
  type RemoteGlobalMenu,
  type RemoteMenuEntry,
} from "@/core/xdg/xdg-app-menu";
import {
  findShortcutMenus,
  genericEditItems,
  toKeyChord,
  type ShortcutItem,
} from "@/core/windows/shortcut-menus";
import { typeKeyChord } from "@/platform/shared/system-commands";
import { cn } from "@/core/util/utils";
import { BAR_OVERFLOW_ATTRIBUTE, BAR_SECTION_ATTRIBUTE, useMenuOverflow } from "./use-menu-overflow";
import { installSelectAll } from "@/core/windows/select-all";
import type { WindowsContextValue } from "@/ui/context/WindowsContext";
import { selectionEqual } from "@/ui/context/windows/window-manager-store";
import { HelpMenuSearch } from "./HelpMenuSearch";
import {
  cleanMenuLabel,
  collectRemoteMenuCommands,
  type MenuCommand,
} from "@/shell/menubar/menu-commands";
import { buildIssueUrl } from "@/shell/menubar/app-help-links";
import { captureLaunchOriginFromElement } from "@/core/windows/launch-origin";
import { ControlPanel, FloatingNotifications } from "./ControlPanel";
import { batteryTone } from "@/ui/components/elements/power-saver";
import { KeyboardMenu } from "./KeyboardMenu";
import { selectKeymap } from "@/ui/hooks/keyboard";
import { Launcher } from "@/shell/launcher/Launcher";
import { PilotiLogo } from "@/ui/components/elements/PilotiLogo";
import { usePlugins } from "@/ui/context/PluginsContext";
import { SystemTrayItem } from "./SystemTray";
import { AppMenuItems, MenuShortcutLabel } from "@/ui/components/elements/AppMenuItems";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

// One array while there is nothing, so memos and effects keep still.
const NO_CLIENTS: NonNullable<ReturnType<typeof usePiloti>["windows"]["list"]> = [];
const NO_TRAY_ITEMS: ReturnType<typeof usePiloti>["tray"]["items"] = [];

function renderRemoteMenuItems(
  entries: readonly RemoteMenuEntry[],
  computerModel: "mac" | "pc",
): React.ReactNode {
  const hasCheckable = entries.some(
    (e) => e.kind !== "separator" && e.checked !== undefined,
  );
  return entries.map((entry) => {
    if (entry.kind === "separator") {
      return <MenubarSeparator key={entry.id} />;
    }

    if (entry.submenu && entry.submenu.length > 0) {
      return (
        <MenubarSub key={entry.id}>
          <MenubarSubTrigger disabled={!entry.enabled} className={hasCheckable ? "pl-8" : undefined}>
            {entry.label}
          </MenubarSubTrigger>
          <MenubarSubContent className="max-h-(--available-height) overflow-y-auto">
            {renderRemoteMenuItems(entry.submenu, computerModel)}
          </MenubarSubContent>
        </MenubarSub>
      );
    }

    if (entry.checked !== undefined) {
      return (
        <MenubarCheckboxItem
          key={entry.id}
          disabled={!entry.enabled}
          checked={entry.checked}
          onClick={() => void entry.activate?.()}
        >
          {entry.label}
          {entry.shortcut && (
            <MenuShortcutLabel shortcut={entry.shortcut} model={computerModel} />
          )}
        </MenubarCheckboxItem>
      );
    }

    return (
      <MenubarItem
        key={entry.id}
        disabled={!entry.enabled}
        className={hasCheckable ? "pl-8" : undefined}
        onClick={() => void entry.activate?.()}
      >
        {entry.label}
        {entry.shortcut && (
          <MenuShortcutLabel shortcut={entry.shortcut} model={computerModel} />
        )}
      </MenubarItem>
    );
  });
}

function selectMenuBarState(wm: WindowsContextValue) {
  const fw = wm.focusedWindow;
  return {
    activeAppDef: wm.activeAppDef,
    windows: wm.windows.map((w) => ({
      id: w.id,
      appId: w.appId,
      title: w.title,
      minimized: w.minimized,
      workspace: w.workspace,
    })),
    focusedWindow: fw
      ? {
        id: fw.id,
        appId: fw.appId,
        title: fw.title,
        maximized: fw.maximized,
        browserUrl: fw.browserUrl,
        iconUrl: fw.iconUrl,
        waylandAppId: fw.waylandAppId,
      }
      : undefined,
    focusedWindowId: wm.focusedWindowId,
    launcherOpen: wm.launcherOpen,
    controlPanelOpen: wm.controlPanelOpen,
    overviewOpen: wm.overviewOpen,
  };
}

type MenuBarState = ReturnType<typeof selectMenuBarState>;

/** `activeAppDef` is rebuilt with fresh arrays on window changes; compare it by content. */
function menuBarStateEqual(a: MenuBarState, b: MenuBarState): boolean {
  if (a.activeAppDef !== b.activeAppDef) {
    if (
      a.activeAppDef.id !== b.activeAppDef.id ||
      a.activeAppDef.name !== b.activeAppDef.name ||
      a.activeAppDef.shortName !== b.activeAppDef.shortName ||
      !selectionEqual(a.activeAppDef.menus, b.activeAppDef.menus)
    ) {
      return false;
    }
  }
  return selectionEqual(
    { ...a, activeAppDef: null },
    { ...b, activeAppDef: null },
  );
}

export const MenuBar = React.memo(function MenuBar() {
  countRender("MenuBar");
  const piloti = usePiloti();
  const captureActivity = useCaptureActivity();
  const { statusItems } = usePlugins();
  const { compositor } = useCapabilities();
  const settings = useDesktopSettings(["activeWorkspace", "bluetoothEnabled", "clock24Hour", "clockShowDate", "clockShowDay", "clockShowSeconds", "computerModel", "connectedWifi", "debugMode", "doNotDisturb", "enabledPluginIds", "installedWebApps", "keyboardLayout", "muted", "pinnedAppIds", "powerMode", "showBatteryPercentage", "soundOverAmplification", "volume", "wifiEnabled", "workspaceCount"]);
  const updateSettings = useUpdateSettings();
  // The compositor starts on its first keymap: put back the chosen one.
  React.useEffect(() => {
    if (settings.keyboardLayout) selectKeymap(piloti, settings.keyboardLayout);
  }, [piloti, settings.keyboardLayout]);
  const { installedXdgApps, launchXdgEntry } = useApps();
  const {
    batteryInfo,
    unreadNotificationCount,
    hasNotifications,
    hasCriticalNotification,
    capturingSessions,
    wifiPresent,
    bluetoothPresent,
    connectedSignal,
  } = useSystemBackendsSelector(
    (s) => ({
      batteryInfo: s.batteryInfo,
      unreadNotificationCount: s.unreadNotificationCount,
      hasNotifications: s.notifications.length > 0,
      hasCriticalNotification: s.notifications.some((n) => !n.read && n.urgency === "critical"),
      capturingSessions: s.capturingSessions,
      wifiPresent: s.wifiPresent,
      bluetoothPresent: s.bluetoothPresent,
      connectedSignal: s.liveWifiNetworks.find((n) => n.ssid === settings.connectedWifi)?.signal,
    }),
    shallowEqual,
  );
  const {
    lockSession,
    requestPowerAction,
    executePowerAction,
    stopCapturing,
    pauseRecording,
    resumeRecording,
    takeScreenshot,
    startScreenRecording,
  } = useSystemActions();
  const altHeld = useAltKey();
  const focusedIdRef = React.useRef<string | null>(null);
  // A menu opened with a click while an app has the keyboard: its keys (Alt
  // for the alternate items, arrows, typing) would go to the app. The shell
  // takes the keyboard while a menu is open, then gives it back.
  React.useEffect(() => {
    if (!compositor) return;
    let lent: string | undefined;
    // What last had the keyboard in a window: a field, or a page. Pressing a
    // menu's title takes it before the menu opens.
    let field: HTMLElement | undefined;
    const onFocusIn = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && target.closest("[data-window-id]")) field = target;
    };
    document.addEventListener("focusin", onFocusIn, true);
    let giveBack: ReturnType<typeof setTimeout> | undefined;
    // A click in an app's window gives it the keyboard, but its press never
    // reaches the shell: close the menu then.
    let stopWatching: (() => void) | undefined;
    // A module's or web page's view only says that it took the focus.
    const onGuestFocus = () => dismissOpenPopups();
    const stop = () => {
      document.removeEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus, true);
      stopWatching?.();
      stopWatching = undefined;
    };
    const unwatch = watchPopupLayer((open) => {
      stop();
      clearTimeout(giveBack);
      if (open) {
        // Already focused, a click in it would say nothing.
        const active = document.activeElement;
        if (active instanceof HTMLElement && active.tagName === "WEBVIEW") active.blur();
        document.addEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus, true);
        let shellHasIt = false;
        stopWatching = piloti.windows.on("change", () => {
          if (piloti.windows.focused === undefined) shellHasIt = true;
          else if (shellHasIt) dismissOpenPopups();
        });
        const focused = piloti.windows.focused;
        if (focused === undefined) return;
        lent = focused;
        piloti.windows.focusShell();
        return;
      }
      // Once the menu has put the focus back on its title, or another menu has
      // opened; unless its action moved to another window or field.
      giveBack = setTimeout(() => {
        const id = field?.closest("[data-window-id]")?.getAttribute("data-window-id");
        if (!field || !id || id !== focusedIdRef.current) return;
        const now = document.activeElement;
        if (!now?.closest("[data-window-id], [role=dialog], input, textarea")) field.focus({ preventScroll: true });
      }, 100);
      const owner = lent;
      lent = undefined;
      // Unless the menu's action moved the keyboard elsewhere.
      if (owner && piloti.windows.focused === undefined) piloti.windows.focus(owner);
    });
    return () => {
      stop();
      clearTimeout(giveBack);
      document.removeEventListener("focusin", onFocusIn, true);
      unwatch();
    };
  }, [compositor, piloti.windows]);
  // Narrow slice: window drags/resizes don't change any of these fields.
  const {
    activeAppDef,
    windows,
    focusedWindow,
    focusedWindowId,
    launcherOpen,
    controlPanelOpen,
    overviewOpen,
  } = useWindowManagerSelector(selectMenuBarState, menuBarStateEqual);
  const {
    focusWindow,
    closeWindow,
    toggleMinimizeWindow,
    toggleMaximizeWindow,
    tileWindow,
    launchApp,
    openWebUrl,
    handleMenuAction,
    setLauncherOpen,
    setControlPanelOpen,
    setAboutOpen,
    openAltTab,
    toggleOverview,
  } = useWindowActions();

  const trayItems = useWatch(piloti.tray, "change", () => piloti.tray.items) ?? NO_TRAY_ITEMS;
  const waylandClients =
    useWatch(piloti.windows, "change", () => piloti.windows.list) ?? NO_CLIENTS;
  focusedIdRef.current = focusedWindowId ?? null;
  const publishedMenuState = useWindowMenuState(focusedWindowId);
  const [exportedMenu, setRemoteMenu] = React.useState<RemoteGlobalMenu | null>(
    null
  );

  const focusedWaylandClient = React.useMemo(
    () =>
      focusedWindow?.waylandAppId
        ? waylandClients.find((w) => w.appId === focusedWindow.waylandAppId)
        : undefined,
    [focusedWindow?.waylandAppId, waylandClients]
  );

  const focusedDesktopEntry = React.useMemo(() => {
    const targetId =
      focusedWaylandClient?.desktopId ?? focusedWindow?.appId ?? "";
    if (!targetId) return undefined;
    return matchXdgEntryForWaylandWindow(installedXdgApps, targetId);
  }, [focusedWaylandClient?.desktopId, focusedWindow?.appId, installedXdgApps]);

  React.useEffect(() => {
    if (!focusedWindow?.waylandAppId || !compositor) {
      setRemoteMenu(null);
      return;
    }

    let cancelled = false;
    let cleanupFn: (() => void) | undefined;

    void discoverRemoteGlobalMenu(
      piloti,
      {
        desktopId: focusedWaylandClient?.desktopId ?? focusedWindow.appId,
        pid: focusedWaylandClient?.pid,
        desktopEntry: focusedDesktopEntry,
        onDesktopAction: (actionId) => {
          if (focusedDesktopEntry) launchXdgEntry(focusedDesktopEntry, actionId);
        },
        onUpdate: (menu) => {
          if (!cancelled) setRemoteMenu(menu);
        },
      },
      () => cancelled
    ).then((stop) => {
      if (cancelled) {
        stop();
      } else {
        cleanupFn = stop;
      }
    });

    return () => {
      cancelled = true;
      cleanupFn?.();
      setRemoteMenu(null);
    };
  }, [
    piloti,
    focusedDesktopEntry,
    focusedWaylandClient?.desktopId,
    focusedWaylandClient?.pid,
    focusedWindow?.appId,
    focusedWindow?.waylandAppId,
    compositor,
    launchXdgEntry,
  ]);

  // Types a shortcut into the native window, once the closing menu has let go of
  // the keyboard.
  const nativeAppId = compositor ? focusedWindow?.waylandAppId : undefined;
  const sendShortcut = React.useCallback(
    (shortcut: string) => {
      if (!nativeAppId) return;
      window.setTimeout(() => {
        piloti.windows.focus(nativeAppId);
        window.setTimeout(() => void typeKeyChord(piloti, toKeyChord(shortcut)), 50);
      }, 100);
    },
    [nativeAppId, piloti],
  );
  const shortcutEntries = React.useCallback(
    (items: readonly ShortcutItem[], prefix: string): RemoteMenuEntry[] =>
      items.map((item, i) =>
        item
          ? { kind: "item", id: `${prefix}-${i}`, label: item[0], enabled: true, shortcut: item[1], activate: () => sendShortcut(item[1]) }
          : { kind: "separator", id: `${prefix}-${i}` },
      ),
    [sendShortcut],
  );

  // The app's own menus; without any, menus made of its keyboard shortcuts.
  const remoteMenu = React.useMemo((): RemoteGlobalMenu | null => {
    if (exportedMenu && exportedMenu.sections.length > 0) return exportedMenu;
    const known =
      nativeAppId && findShortcutMenus([focusedWaylandClient?.desktopId, focusedWindow?.appId]);
    if (!known) return exportedMenu;
    return {
      source: "shortcuts",
      sections: known.map((section) => ({
        title: section.title,
        items: shortcutEntries(section.items, `key-${section.title}`),
      })),
      appActions: exportedMenu?.appActions ?? [],
      cleanup: () => { },
    };
  }, [exportedMenu, nativeAppId, focusedWaylandClient?.desktopId, focusedWindow?.appId, shortcutEntries]);

  // With debug on, the app menu says what kind of window this is and where its
  // menus come from.
  const debugLine = settings.debugMode
    ? [
      !focusedWindow
        ? "Desktop"
        : focusedWindow.waylandAppId
          ? "Wayland"
          : resolveAppModuleByUrl(focusedWindow.browserUrl)
            ? "App module"
            : focusedWindow.browserUrl
              ? "Web view"
              : "Shell",
      remoteMenu
        ? `${remoteMenu.source}${remoteMenu.busName ? ` (${remoteMenu.busName})` : ""}`
        : nativeAppId
          ? "generic"
          : "piloti",
    ].join(" · ")
    : null;

  // With no window focused, the menus are the desktop's.
  const bare = activeAppDef.id === "desktop";
  const appMenus = activeAppDef.menus;
  // Edit, Window and Help come once: the app's own replaces or joins the shell's.
  const isTitle = (title: string, names: string[]) => names.includes(cleanMenuLabel(title).toLowerCase());
  const editNames = ["edit", "édition", "éditer", "editer", "editar", _("Edit").toLowerCase()];
  const helpNames = ["help", "aide", "ayuda", _("Help").toLowerCase()];
  const windowNames = ["window", "fenêtre", "ventana", _("Window").toLowerCase()];
  const appHasEdit = Boolean(remoteMenu?.sections.some((s) => isTitle(s.title, editNames)));
  const helpSection = remoteMenu?.sections.find((s) => isTitle(s.title, helpNames));
  const { app: appMenuActions, help: appHelpActions } = splitHelpActions(remoteMenu?.appActions ?? []);
  // The app's help joins the shell's Help menu: its Help menu, or its actions.
  const appHelpItems = [...(helpSection?.items ?? []), ...appHelpActions];
  const appWindowItems = remoteMenu?.sections.find((s) => isTitle(s.title, windowNames))?.items;
  // A menu discovered over D-Bus is shown as the app exports it: the shell adds
  // none of its own entries or menus to it, nor moves any.
  const discovered = Boolean(exportedMenu && exportedMenu.sections.length > 0);
  const barSections =
    remoteMenu?.sections.filter(
      (s) => discovered || (!isTitle(s.title, helpNames) && !isTitle(s.title, windowNames)),
    ) ?? [];
  // The app's menus that don't fit go under a "»" button at their end.
  const barRef = React.useRef<HTMLDivElement | null>(null);
  const shownSections = useMenuOverflow(barRef, barSections.map((s) => s.title));
  const hiddenSections = barSections.slice(shownSections);
  // Its loose entries, without the separators that would start or end the menu.
  const discoveredActions = (discovered ? exportedMenu!.appActions : []).filter(
    (entry, i, all) => entry.kind !== "separator" || (i > 0 && i < all.length - 1),
  );

  // The shell's Edit menu on a native window types the keys; on its own pages
  // it uses the document.
  const moduleWindow = Boolean(resolveAppModuleByUrl(focusedWindow?.browserUrl));
  const editCommand = React.useCallback(
    (command: "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll") => {
      if (nativeAppId) {
        const index = { undo: 0, redo: 1, cut: 3, copy: 4, paste: 5, selectAll: 7 }[command];
        sendShortcut(genericEditItems()[index]![1]);
      } else if (bare && (command === "copy" || command === "cut" || command === "paste")) {
        // The desktop's own clipboard: its files, not text.
        window.dispatchEvent(new CustomEvent(`piloti:desktop-${command}`));
      } else if (bare && (command === "undo" || command === "redo")) {
        void (command === "undo" ? undoFileOperation() : redoFileOperation());
      } else if (command === "selectAll") {
        handleMenuAction("edit:select-all");
      } else {
        // Once the menu has closed and given the keyboard back. A module is
        // another page: it runs the command on its own field.
        window.setTimeout(() => {
          if (moduleWindow) {
            // The keys it types go where the shell's focus is: its view, not the menu bar.
            document.querySelector<HTMLElement>(`webview[data-module-view="${focusedWindowId}"]`)?.focus();
            handleMenuAction(`edit:${command}`);
          } else void runEditCommand(command);
        }, 100);
      }
    },
    [nativeAppId, sendShortcut, handleMenuAction, moduleWindow, focusedWindowId, bare],
  );

  // The clipboard history pastes what was chosen; the bare desktop takes files, not text.
  React.useEffect(
    () => onShellEvent("piloti:paste-into-window", () => void (bare || editCommand("paste"))),
    [bare, editCommand],
  );

  const localeTag = getLocale() === "fr" ? "fr-FR" : "en-US";

  const formatTime = React.useCallback(
    (date: Date) => {
      const dateParts: string[] = [];
      if (settings.clockShowDay) {
        const wd = date.toLocaleDateString(localeTag, { weekday: "short" });
        dateParts.push(wd.endsWith(".") ? wd : `${wd}.`);
      }
      if (settings.clockShowDate) {
        const mo = date
          .toLocaleDateString(localeTag, { month: "short" })
          .toLowerCase();
        const moClean = mo.endsWith(".") ? mo : `${mo}.`;
        dateParts.push(`${moClean} ${date.getDate()}`);
      }
      const timeStr = date.toLocaleTimeString(localeTag, {
        hour12: !settings.clock24Hour,
        hour: settings.clock24Hour ? "2-digit" : "numeric",
        minute: "2-digit",
        ...(settings.clockShowSeconds ? { second: "2-digit" as const } : {}),
      });
      return dateParts.length > 0
        ? `${dateParts.join(" ")},\u00A0 ${timeStr}`
        : timeStr;
    },
    [
      localeTag,
      settings.clock24Hour,
      settings.clockShowSeconds,
      settings.clockShowDate,
      settings.clockShowDay,
    ],
  );

  const [formattedClock, setFormattedClock] = React.useState(() =>
    formatTime(new Date())
  );

  React.useEffect(() => {
    // The label has minute precision: wake once per minute, aligned to :00.
    setFormattedClock(formatTime(new Date()));
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      const msToNextMinute = settings.clockShowSeconds
        ? 1000 - now.getMilliseconds() + 20
        : 60_000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50;
      timer = setTimeout(() => {
        const next = formatTime(new Date());
        setFormattedClock((prev) => (prev === next ? prev : next));
        schedule();
      }, msToNextMinute);
    };
    schedule();
    // Resync after sleep/resume or a hidden tab (timers drift or pause).
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      setFormattedClock(formatTime(new Date()));
      schedule();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [formatTime, settings.clockShowSeconds]);

  const headerRef = React.useRef<HTMLElement | null>(null);

  // One About window per app (Help ▸ About <App>).
  const [aboutApps, setAboutApps] = React.useState<AppDefinition[]>([]);
  const openAppAbout = React.useCallback((app: AppDefinition) => {
    setAboutApps((prev) => (prev.some((a) => a.id === app.id) ? prev : [...prev, app]));
  }, []);
  const issueUrl = buildIssueUrl(activeAppDef.id === "desktop" ? "Piloti Desktop" : activeAppDef.name);
  const [helpMenuOpen, setHelpMenuOpen] = React.useState(false);
  const helpSearchInputRef = React.useRef<HTMLInputElement | null>(null);
  const hasRemoteSections = Boolean(remoteMenu && remoteMenu.sections.length > 0);

  // Every runnable menu item, for Help ▸ search (Cmd+K).
  const menuCommands = React.useMemo<MenuCommand[]>(() => {
    const out: MenuCommand[] = [];
    const add = (path: string[], label: string, run: () => void, extra?: Partial<MenuCommand>) =>
      out.push({ id: `${path.join("/")}:${label}`, label, path, run, ...extra });
    const appName = _(activeAppDef.shortName);

    if (remoteMenu) {
      collectRemoteMenuCommands(remoteMenu.appActions, [appName], out);
      remoteMenu.sections.forEach((section) =>
        collectRemoteMenuCommands(section.items, [cleanMenuLabel(section.title)], out),
      );
    }
    if (!hasRemoteSections) {
      for (const section of activeAppDef.menus) {
        for (const item of section.items) {
          if (item.actionId === "shell:fullscreen" && compositor) continue;
          const state = publishedMenuState[item.actionId];
          if (state?.hidden) continue;
          add([_(section.title)], _(item.label), () => handleMenuAction(item.actionId), {
            id: `app:${item.actionId}`,
            shortcut: item.shortcut,
            checked: state?.checked ?? item.checked,
            disabled: state?.disabled ?? false,
          });
        }
      }
    }

    const edit = _("Edit");
    // The app's own Edit entries are already listed.
    if (!discovered && !appHasEdit) {
      add([edit], _("Undo"), () => editCommand("undo"), { shortcut: "Ctrl+Z" });
      add([edit], _("Redo"), () => editCommand("redo"), { shortcut: "Ctrl+Shift+Z" });
      add([edit], _("Cut"), () => editCommand("cut"), { shortcut: "Ctrl+X" });
      add([edit], _("Copy"), () => editCommand("copy"), { shortcut: "Ctrl+C" });
      add([edit], _("Paste"), () => editCommand("paste"), { shortcut: "Ctrl+V" });
      if (hasRemoteSections || !activeAppDef.menus.some((m) => m.title === "Edit")) {
        add([edit], _("Select All"), () => editCommand("selectAll"), { shortcut: "Ctrl+A" });
      }
    }

    if (focusedWindowId) {
      const win = _("Window");
      const id = focusedWindowId;
      add([win], _("Minimize"), () => toggleMinimizeWindow(id), { shortcut: "Alt+M" });
      add([win], focusedWindow?.maximized ? _("Restore") : _("Maximize"), () => toggleMaximizeWindow(id), { shortcut: "Alt+F" });
      add([win], _("Left Side"), () => tileWindow(id, "left"), { shortcut: "Alt+[" });
      add([win], _("Right Side"), () => tileWindow(id, "right"), { shortcut: "Alt+]" });
      add([win], _("Close"), () =>
        emitShellEvent("piloti:request-animated-close", { windowId: id }),
        { shortcut: "Alt+W" });
    }

    const shellMenu = "Piloti";
    add([shellMenu], _("About"), () => setAboutOpen(true));
    add([shellMenu], _("Settings"), () => launchApp("settings"), { shortcut: "Alt+," });
    add([shellMenu], _("App Market"), () => launchApp("applications"));
    add([_("Desktop")], _("Reload desktop"), () => window.location.reload());
    add([shellMenu], _("Lock the Screen"), () => lockSession(), { shortcut: "⌃⌘Q" });
    add([shellMenu], _("Suspend…"), () => requestPowerAction("suspend"));
    add([shellMenu], _("Restart…"), () => requestPowerAction("restart"));
    add([shellMenu], _("Turn Off…"), () => requestPowerAction("poweroff"));
    add([shellMenu], _("Log Out…"), () => requestPowerAction("logout"));

    const help = _("Help");
    add([help], _("About %s", _(activeAppDef.name)), () => openAppAbout(activeAppDef));
    return out;
  }, [
    focusedWindow?.maximized,
    focusedWindowId,
    handleMenuAction,
    hasRemoteSections,
    compositor,
    launchApp,
    lockSession,
    remoteMenu,
    requestPowerAction,
    setAboutOpen,
    tileWindow,
    toggleMaximizeWindow,
    toggleMinimizeWindow,
    publishedMenuState,
    activeAppDef,
    openAppAbout,
    appHasEdit,
    discovered,
    editCommand,
  ]);

  const focusedWindowIdRef = React.useRef(focusedWindowId);
  focusedWindowIdRef.current = focusedWindowId;
  React.useEffect(() => installSelectAll(() => focusedWindowIdRef.current), []);

  React.useEffect(() => {
    const onOpenHud = () => {
      setLauncherOpen(false);
      setControlPanelOpen(false);
      setHelpMenuOpen(true);
      requestAnimationFrame(() => helpSearchInputRef.current?.focus());
    };
    return onShellEvent("piloti:open-command-hud", onOpenHud);
  }, [setControlPanelOpen, setLauncherOpen]);

  const launcherOpenedAtRef = React.useRef(0);
  React.useEffect(() => {
    if (launcherOpen) launcherOpenedAtRef.current = performance.now();
  }, [launcherOpen]);
  const pilotiTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const controlPanelPopupRef = React.useRef<HTMLDivElement | null>(null);
  const rightClusterRef = React.useRef<HTMLDivElement | null>(null);
  // The launcher rests under the screen's top-right corner, not under the
  // tray: the tray changes width (clock, indicators) and the launcher must
  // not move while it is open. Where it was dragged is a translate on top.
  const launcherAnchor = React.useMemo(
    () => ({
      getBoundingClientRect: () => {
        const bottom = rightClusterRef.current?.getBoundingClientRect().bottom ?? 0;
        return new DOMRect(window.innerWidth, 0, 0, bottom);
      },
    }),
    [],
  );

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.metaKey && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setLauncherOpen(false);
        setControlPanelOpen(false);
        requestAnimationFrame(() => {
          pilotiTriggerRef.current?.focus();
          if (pilotiTriggerRef.current?.getAttribute("aria-expanded") !== "true") {
            pilotiTriggerRef.current?.click();
          }
        });
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [setControlPanelOpen, setLauncherOpen]);

  React.useEffect(() => {
    const onDismissPopups = () => {
      setLauncherOpen(false);
      setControlPanelOpen(false);
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      );
    };
    const offDismissPopups = onShellEvent("piloti:dismiss-popups", onDismissPopups);
    return () => {
      offDismissPopups();
    };
  }, [setControlPanelOpen, setLauncherOpen]);

  const handlePowerMenuClick = (
    action: "logout" | "suspend" | "restart" | "poweroff",
    event: React.MouseEvent
  ) => {
    if (event.altKey || altHeld) {
      void executePowerAction(action);
    } else {
      requestPowerAction(action);
    }
  };

  return (
    <header
      ref={headerRef}
      className="relative z-[200] flex h-[30px] w-full shrink-0 items-stretch justify-between gap-2 px-0 text-ui-body text-ui-label select-none dark:text-white"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 ui-material-hud" />
      {/* Left: System, Active App & Application Menus */}
      <div className="flex h-full min-w-0 flex-1 items-stretch overflow-hidden">
        {/* Menus that don't fit wrap onto a hidden second row: they disappear
            whole (last ones first) instead of being cut mid-word. */}
        <Menubar ref={barRef} modal={false} className="min-w-0 flex-1 flex-wrap content-start overflow-hidden">
          {/* System / Piloti Logo Menu — flush to top-left screen corner for Fitt's law */}
          <MenubarMenu>
            <MenubarTrigger
              ref={pilotiTriggerRef}
              aria-label={_("Piloti Menu")}
              className="gap-1.5 rounded-none rounded-r-ui-control pl-2.5 pr-2 font-semibold tracking-tight"
            >
              <PilotiLogo className="size-4.5" />
            </MenubarTrigger>
            <MenubarContent alignOffset={6}>
              <MenubarItem onClick={() => setAboutOpen(true)}>
                {_("About")}
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem
                onClick={(e) => {
                  captureLaunchOriginFromElement(e.currentTarget);
                  launchApp("settings");
                }}
              >
                {_("Settings…")}
                <MenuShortcutLabel
                  shortcut="Alt+,"
                  model={settings.computerModel}
                />
              </MenubarItem>
              <MenubarItem
                onClick={(e) => {
                  captureLaunchOriginFromElement(e.currentTarget);
                  launchApp("applications");
                }}
              >
                {_("Applications…")}
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onClick={(e) => handlePowerMenuClick("suspend", e)}>
                {altHeld ? _("Suspend") : _("Suspend…")}
              </MenubarItem>
              <MenubarItem onClick={(e) => handlePowerMenuClick("restart", e)}>
                {altHeld ? _("Restart") : _("Restart…")}
              </MenubarItem>
              <MenubarItem onClick={(e) => handlePowerMenuClick("poweroff", e)}>
                {altHeld ? _("Turn Off") : _("Turn Off…")}
              </MenubarItem>
              <MenubarSeparator />
              <MenubarItem onClick={() => lockSession()}>
                {_("Lock the Screen")}
                <MenuShortcutLabel
                  shortcut="⌃⌘Q"
                  model={settings.computerModel}
                />
              </MenubarItem>
              <MenubarItem onClick={(e) => handlePowerMenuClick("logout", e)}>
                {altHeld ? _("Log Out") : _("Log Out…")}
              </MenubarItem>
            </MenubarContent>
          </MenubarMenu>

          {/* Active Application Bold Menu */}
          <MenubarMenu>
              <MenubarTrigger app>
                <span className="max-w-[180px] truncate">
                  {_(activeAppDef.shortName)}
                </span>
              </MenubarTrigger>
              <MenubarContent>
                {discovered ? (
                  <>
                    {debugLine && <MenubarItem disabled>{debugLine}</MenubarItem>}
                    {renderRemoteMenuItems(discoveredActions, settings.computerModel)}
                    {!debugLine && discoveredActions.length === 0 && (
                      <MenubarItem disabled>{_(activeAppDef.name)}</MenubarItem>
                    )}
                  </>
                ) : (
                  <>
                    <MenubarItem onClick={() => openAppAbout(activeAppDef)}>
                      {_("About %s", _(activeAppDef.name))}
                    </MenubarItem>
                    {debugLine && <MenubarItem disabled>{debugLine}</MenubarItem>}
                    {appMenuActions.length > 0 && (
                      <>
                        <MenubarSeparator />
                        {renderRemoteMenuItems(appMenuActions, settings.computerModel)}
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
                          <MenuShortcutLabel
                            shortcut="Alt+,"
                            model={settings.computerModel}
                          />
                        </MenubarItem>
                        <MenubarSeparator />
                        {/* The shell is a web page: reloading it restarts the desktop. */}
                        <MenubarItem onClick={() => window.location.reload()}>
                          {_("Reload desktop")}
                        </MenubarItem>
                      </>
                    )}
                    {focusedWindowId && (
                      <>
                        <MenubarSeparator />
                        <MenubarItem
                          onClick={() =>
                            emitShellEvent("piloti:request-animated-close", { windowId: focusedWindowId })
                          }
                        >
                          {_("Quit %s", _(activeAppDef.shortName))}
                          <MenuShortcutLabel
                            shortcut="Alt+W"
                            model={settings.computerModel}
                          />
                        </MenubarItem>
                      </>
                    )}
                  </>
                )}
              </MenubarContent>
            </MenubarMenu>

          {/* Contextual App Menus (live XDG/D-Bus menus when exported, else catalog fallback) */}
          {remoteMenu && remoteMenu.sections.length > 0
            ? (
              <>
                {barSections.slice(0, shownSections).map((section) => (
                  <MenubarMenu
                    key={`remote-${remoteMenu.sections.indexOf(section)}-${section.title}`}
                    onOpenChange={(open) => {
                      if (open) remoteMenu.aboutToShowSection?.(remoteMenu.sections.indexOf(section));
                    }}
                  >
                    <MenubarTrigger {...{ [BAR_SECTION_ATTRIBUTE]: true }}>{section.title}</MenubarTrigger>
                    <MenubarContent>
                      {renderRemoteMenuItems(section.items, settings.computerModel)}
                    </MenubarContent>
                  </MenubarMenu>
                ))}
                {hiddenSections.length > 0 && (
                  <MenubarMenu
                    onOpenChange={(open) => {
                      if (!open) return;
                      for (const section of hiddenSections) {
                        remoteMenu.aboutToShowSection?.(remoteMenu.sections.indexOf(section));
                      }
                    }}
                  >
                    <MenubarTrigger aria-label={_("More menus")} {...{ [BAR_OVERFLOW_ATTRIBUTE]: true }}>
                      <SymbolicIcon name="view-more-horizontal" fallback={ChevronsRightIcon} />
                    </MenubarTrigger>
                    <MenubarContent>
                      {renderRemoteMenuItems(
                        hiddenSections.map((section) => ({
                          kind: "item" as const,
                          id: `more-${remoteMenu.sections.indexOf(section)}`,
                          label: section.title,
                          enabled: true,
                          submenu: section.items,
                        })),
                        settings.computerModel,
                      )}
                    </MenubarContent>
                  </MenubarMenu>
                )}
              </>
            )
            : appMenus
              .filter((section) => section.title !== "View")
              .map((section) => {
                return (
                  <MenubarMenu key={section.title}>
                    <MenubarTrigger>{_(section.title)}</MenubarTrigger>
                    <MenubarContent>
                      <AppMenuItems
                        items={section.items}
                        menuState={publishedMenuState}
                        onAction={handleMenuAction}
                        computerModel={settings.computerModel}
                      />
                    </MenubarContent>
                  </MenubarMenu>
                );
              })}

          {/* Edit Menu (generic one only when the app has no Edit menu of its own) */}
          {!discovered && (hasRemoteSections ? !appHasEdit : !activeAppDef.menus.some((m) => m.title === "Edit")) && (
            <MenubarMenu>
              <MenubarTrigger>{_("Edit")}</MenubarTrigger>
              <MenubarContent>
                <MenubarItem onClick={() => editCommand("undo")}>
                  {_("Undo")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+Z"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem onClick={() => editCommand("redo")}>
                  {_("Redo")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+Shift+Z"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarSeparator />
                <MenubarItem onClick={() => editCommand("cut")}>
                  {_("Cut")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+X"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem onClick={() => editCommand("copy")}>
                  {_("Copy")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+C"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem onClick={() => editCommand("paste")}>
                  {_("Paste")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+V"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarSeparator />
                <MenubarItem onClick={() => editCommand("selectAll")}>
                  {_("Select All")}
                  <MenuShortcutLabel
                    shortcut="Ctrl+A"
                    model={settings.computerModel}
                  />
                </MenubarItem>
              </MenubarContent>
            </MenubarMenu>
          )}

          {/* View Menu (always after Edit) */}
          {!(remoteMenu && remoteMenu.sections.length > 0) &&
            appMenus
              .filter((section) => section.title === "View")
              .map((section) => {
                const visibleItems = section.items.filter(
                  (i) => i.actionId !== "shell:fullscreen" || !compositor,
                );
                return (
                  <MenubarMenu key={section.title}>
                    <MenubarTrigger>{_(section.title)}</MenubarTrigger>
                    <MenubarContent>
                      <AppMenuItems
                        items={visibleItems}
                        menuState={publishedMenuState}
                        onAction={handleMenuAction}
                        computerModel={settings.computerModel}
                      />
                    </MenubarContent>
                  </MenubarMenu>
                );
              })}

          {/* Universal Window Menu (matches top-left WindowMenuButton + active app window list) */}
          {!discovered && (
            <MenubarMenu>
              <MenubarTrigger>{_("Window")}</MenubarTrigger>
              <MenubarContent>
                <MenubarItem
                  disabled={!focusedWindowId}
                  onClick={() => focusedWindowId && toggleMinimizeWindow(focusedWindowId)}
                >
                  {_("Minimize")}
                  <MenuShortcutLabel
                    shortcut="Alt+M"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem
                  disabled={!focusedWindowId}
                  onClick={() => focusedWindowId && toggleMaximizeWindow(focusedWindowId)}
                >
                  {focusedWindow?.maximized ? _("Restore") : _("Maximize")}
                  <MenuShortcutLabel
                    shortcut="Alt+F"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem
                  disabled={!focusedWindowId}
                  onClick={() => focusedWindowId && tileWindow(focusedWindowId, "left")}
                >
                  {_("Left Side")}
                  <MenuShortcutLabel
                    shortcut="Alt+["
                    model={settings.computerModel}
                  />
                </MenubarItem>
                <MenubarItem
                  disabled={!focusedWindowId}
                  onClick={() => focusedWindowId && tileWindow(focusedWindowId, "right")}
                >
                  {_("Right Side")}
                  <MenuShortcutLabel
                    shortcut="Alt+]"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                {focusedWindow?.browserUrl && (
                  <>
                    <MenubarSeparator />
                    <MenubarItem
                      onClick={() =>
                        toggleWebAppInstall({
                          piloti,
                          installedWebApps: settings.installedWebApps ?? [],
                          pinnedAppIds: settings.pinnedAppIds,
                          updateSettings,
                          url: focusedWindow.browserUrl ?? "",
                          title: focusedWindow.title,
                          iconUrl: focusedWindow.iconUrl,
                        })
                      }
                    >
                      {findMatchingWebApp(
                        focusedWindow.browserUrl,
                        settings.installedWebApps ?? []
                      )
                        ? _("Remove Web App")
                        : _("Install Web App")}
                    </MenubarItem>
                  </>
                )}
                <MenubarSeparator />
                <MenubarItem
                  disabled={!focusedWindowId}
                  onClick={() =>
                    focusedWindowId &&
                    emitShellEvent("piloti:request-animated-close", { windowId: focusedWindowId })
                  }
                >
                  {_("Close")}
                  <MenuShortcutLabel
                    shortcut="Alt+W"
                    model={settings.computerModel}
                  />
                </MenubarItem>
                {(() => {
                  const appWindows = focusedWindowId
                    ? windows.filter((w) => w.appId === activeAppDef.id)
                    : [];
                  if (appWindows.length === 0) return null;
                  return (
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
                  );
                })()}
                {appWindowItems && (
                  <>
                    <MenubarSeparator />
                    {renderRemoteMenuItems(appWindowItems, settings.computerModel)}
                  </>
                )}
              </MenubarContent>
            </MenubarMenu>
          )}

          {/* Help Menu. On a discovered menu it only shows for the command search. */}
          {(!discovered || helpMenuOpen) && (
            <MenubarMenu
              open={helpMenuOpen}
              onOpenChange={(open) => {
                setHelpMenuOpen(open);
                if (open && helpSection) remoteMenu?.aboutToShowSection?.(remoteMenu.sections.indexOf(helpSection));
              }}
            >
              <MenubarTrigger>{_("Help")}</MenubarTrigger>
              <MenubarContent className="w-[22rem]" initialFocus={helpSearchInputRef}>
                <HelpMenuSearch
                  commands={menuCommands}
                  model={settings.computerModel}
                  inputRef={helpSearchInputRef}
                  onRun={(command) => {
                    setHelpMenuOpen(false);
                    // Let the menu close (and focus return) before running the command.
                    requestAnimationFrame(() => command.run());
                  }}
                />
                {appHelpItems.length > 0 && (
                  <>
                    <MenubarSeparator />
                    {renderRemoteMenuItems(appHelpItems, settings.computerModel)}
                  </>
                )}
                <MenubarSeparator />
                <MenubarItem
                  onClick={() => {
                    if (!compositor) {
                      window.open(issueUrl, "_blank", "noopener,noreferrer");
                    } else {
                      openWebUrl(issueUrl, { title: _("Report Issue") });
                    }
                  }}
                >
                  {_("Report issue…")}
                </MenubarItem>
              </MenubarContent>
            </MenubarMenu>
          )}
        </Menubar>
      </div>

      {/* Center: Workspace Indicators or Touch Window Switcher */}
      <button
        type="button"
        data-menubar-nav="workspace"
        aria-label={_("Toggle Overview")}
        title={`${_("Overview")} (Meta+↑ / F3)`}
        aria-pressed={overviewOpen}
        onClick={() => toggleOverview()}
        className={cn(
          // Always visible: the menus give way first.
          "flex h-full shrink-0 cursor-default items-center gap-[5px] rounded-ui-control px-2 outline-none transition-colors focus-visible:bg-black/10 dark:focus-visible:bg-white/12",
          overviewOpen
            ? "bg-black/8 dark:bg-white/12"
            : "hover-fill:bg-black/8 dark:hover-fill:bg-white/12"
        )}
      >
        {Array.from(
          { length: settings.workspaceCount },
          (_, idx) => idx + 1
        ).map((ws) => {
          const active = settings.activeWorkspace === ws;
          const hasWins = windows.some((w) => w.workspace === ws);
          return (
            <span
              key={ws}
              className={cn(
                "h-[6px] rounded-full transition-[width,background-color] duration-[var(--fx-duration-quick)] ease-[var(--fx-ease-settle)] motion-reduce:transition-none",
                active
                  ? "w-[12px] bg-ui-label shadow-xs dark:bg-white"
                  : hasWins
                    ? "w-[6px] bg-ui-label/55 dark:bg-white/55"
                    : "w-[6px] bg-ui-label/28 dark:bg-white/28"
              )}
            />
          );
        })}
      </button>

      {/* Right: System Tray, Launcher & Control panel (flush to top-right screen corner) */}
      <div
        ref={rightClusterRef}
        className="flex h-full shrink-0 items-stretch justify-end gap-0.5 md:flex-1 [&_svg]:pointer-events-none [&_svg]:shrink-0"
      >
        {captureActivity && (
          <span
            role="img"
            aria-label={captureActivity === "camera" ? _("Camera in use") : _("Microphone in use")}
            title={captureActivity === "camera" ? _("Camera in use") : _("Microphone in use")}
            className={cn(
              "mr-1 flex h-full shrink-0 items-center px-1",
            )}
          >
            <span
              className={cn(
                "size-2 rounded-full",
                captureActivity === "camera" ? "bg-red-500" : "bg-orange-500",
              )}
            />
          </span>
        )}
        {capturingSessions.map((cap) => {
          const isRec = cap.kind === CapturingKind.Recording;
          const paused = isRec && cap.runningSinceMs === undefined;
          return (
            <div
              key={cap.id}
              className="mr-1 flex h-[22px] shrink-0 items-center gap-1 rounded-full bg-rose-500/85 px-2 text-ui-caption font-semibold text-white"
            >
              <span className="size-1.5 animate-pulse rounded-full bg-white" />
              <span>
                {isRec
                  ? paused ? "Paused" : "REC"
                  : cap.kind === CapturingKind.Agent ? cap.agent : "Sharing"}
              </span>
              {isRec && (
                <button
                  type="button"
                  aria-label={paused ? "Resume Recording" : "Pause Recording"}
                  onClick={() =>
                    paused ? resumeRecording(cap.id) : pauseRecording(cap.id)
                  }
                  className="rounded-full p-0.5 hover-fill:bg-white/20"
                >
                  {paused ? (
                    <SymbolicIcon name="media-playback-start" fallback={PlayIcon} className="size-2.5" />
                  ) : (
                    <SymbolicIcon name="media-playback-pause" fallback={PauseIcon} className="size-2.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                aria-label={_("Stop Capture")}
                onClick={() => stopCapturing(cap.id)}
                className="rounded-full p-0.5 hover-fill:bg-white/20"
              >
                <SymbolicIcon name="media-playback-stop" fallback={SquareIcon} className="size-2.5 fill-current" />
              </button>
            </div>
          );
        })}

        {statusItems.map((item) => (
          <button
            key={item.fullId}
            type="button"
            title={item.tooltip || item.label}
            onClick={() => {
              try {
                item.onClick?.();
              } catch (err) {
                console.error(`[Plugin:${item.pluginId}] status click error:`, err);
              }
            }}
            className="flex h-full shrink-0 cursor-default items-center rounded-ui-control px-2 text-ui-body font-medium outline-none select-none hover-fill:bg-black/8 active:bg-black/14 focus-visible:bg-black/10 dark:hover-fill:bg-white/10 dark:active:bg-white/18 dark:focus-visible:bg-white/12"
          >
            {item.label}
          </button>
        ))}

        {(settings.enabledPluginIds ?? ["app-indicator"]).includes("app-indicator") &&
          trayItems.map((item) => (
            <SystemTrayItem key={item.id} item={item} />
          ))}

        <KeyboardMenu />

        {/* Launcher Trigger & Popover */}
        <DropdownMenu
          modal={false}
          open={launcherOpen}
          onOpenChange={(open, details) => {
            // Launcher toggles elsewhere (dock tile) handle their own click:
            // pressing them must not first close the launcher as an
            // outside press, then reopen it.
            // (outside press: the event target; focus moving there: the
            // related target).
            const event = details?.event as FocusEvent | undefined;
            const isToggle = (node: EventTarget | null | undefined) =>
              node instanceof Element &&
              Boolean(node.closest("[data-launcher-toggle]"));
            if (!open && (isToggle(event?.target) || isToggle(event?.relatedTarget))) {
              return;
            }
            // Opening from the keyboard moves focus to the shell, which first
            // reads as a focus loss and would close the launcher at once.
            if (
              !open &&
              details?.reason === "focus-out" &&
              performance.now() - launcherOpenedAtRef.current < 500
            ) {
              return;
            }
            setLauncherOpen(open);
            if (open) setControlPanelOpen(false);
          }}
        >
          <DropdownMenuTrigger
            data-menubar-nav="launcher"
            aria-label={`${_("Launcher")} (Super)`}
            className="flex h-full shrink-0 cursor-default items-center rounded-ui-control px-2 outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
          >
            <SymbolicIcon name="view-app-grid" fallback={LayoutGridIcon} className="size-4 text-ui-label/90 dark:text-white/90" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            anchor={launcherAnchor}
            align="end"
            alignOffset={5}
            sideOffset={6}
            keepMounted
            // The launcher keeps itself on screen (`Launcher.tsx`).
            collisionAvoidance={{ side: "none", align: "none" }}
            data-menu="launcher"
            // 6px from the screen edge (alignOffset 5 + mr-px), like the Piloti menu.
            className="mr-px w-[312px] max-w-[calc(100vw-16px)] overflow-hidden p-0"
          >
            <Launcher />
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Control panel & Clock Trigger */}
        <DropdownMenu
          modal={false}
          open={controlPanelOpen}
          onOpenChange={(open) => {
            setControlPanelOpen(open);
            if (open) setLauncherOpen(false);
          }}
        >
          <DropdownMenuTrigger
            data-menubar-nav="control-panel"
            aria-label={_("Control panel and Notifications")}
            data-control-panel-trigger
            onWheel={(e) => {
              if (e.deltaY === 0) return;
              e.preventDefault();
              const step = e.deltaY < 0 ? 5 : -5;
              const next = Math.max(0, Math.min(settings.soundOverAmplification ? 150 : 100, settings.volume + step));
              updateSettings({ volume: next, muted: next === 0 });
            }}
            className="flex h-full shrink-0 cursor-default items-center gap-2 rounded-none rounded-l-ui-control pl-2.5 pr-3 text-ui-body font-normal outline-none select-none active:bg-black/14 data-popup-open:bg-black/12 focus-visible:bg-black/10 dark:active:bg-white/18 dark:data-popup-open:bg-white/15 dark:focus-visible:bg-white/12"
          >
            <span className="flex items-center gap-1.5 text-ui-label/90 dark:text-white/90">
              {settings.doNotDisturb ? (
                <SymbolicIcon name="notifications-disabled" fallback={BellOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
              ) : hasNotifications ? (
                <SymbolicIcon name="preferences-system-notifications" fallback={BellIcon}
                  className={cn(
                    "size-4",
                    hasCriticalNotification
                      ? "text-ui-accent"
                      : "text-ui-label/90 dark:text-white/90"
                  )}
                />
              ) : null}
              {!wifiPresent ? null : settings.wifiEnabled ? (
                <WifiSignalIcon signal={connectedSignal} className="size-4" />
              ) : (
                <SymbolicIcon name="network-wireless-disabled" fallback={WifiOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
              )}
              {!bluetoothPresent ? null : settings.bluetoothEnabled ? (
                <SymbolicIcon name="bluetooth-active" fallback={BluetoothIcon} className="size-4" />
              ) : (
                <SymbolicIcon name="bluetooth-disabled" fallback={BluetoothOffIcon} className="size-4 text-ui-label/45 dark:text-white/45" />
              )}
              <SoundVolumeIcon volume={settings.volume} muted={settings.muted} className="size-4" />
              {batteryInfo.present && (
                <span
                  data-slot="menubar-battery"
                  // The icon turns orange in power saver mode, not the percentage.
                  {...(settings.powerMode === "power-saver" && { title: _("Power Saver") })}
                  className={cn(
                    "inline-flex items-center gap-1 text-ui-body tabular-nums",
                    batteryTone(settings.powerMode)
                  )}
                >
                  {batteryInfo.charging ? (
                    <SymbolicIcon name="battery-good-charging" fallback={BatteryChargingIcon} className="size-4" />
                  ) : batteryInfo.percentage <= 20 ? (
                    <SymbolicIcon name="battery-caution" fallback={BatteryLowIcon} className="size-4 text-amber-500" />
                  ) : (
                    <SymbolicIcon name="battery-good" fallback={BatteryIcon} className="size-4" />
                  )}
                  {settings.showBatteryPercentage && (
                    <span>{batteryInfo.percentage}%</span>
                  )}
                </span>
              )}
            </span>

            <span className="flex items-center tracking-tight tabular-nums whitespace-nowrap">
              {formattedClock}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            ref={controlPanelPopupRef}
            tabIndex={-1}
            initialFocus={controlPanelPopupRef}
            // Built once, then shown and hidden.
            keepMounted
            align="end"
            sideOffset={6}
            data-menu="control-panel"
            // The scroll container is padded so the panel and notification
            // shadows (same as menus) are not clipped by its overflow.
            className="-mr-[11px] w-[348px] max-w-[calc(100vw-8px)] overflow-x-hidden overflow-y-auto rounded-none border-0 bg-transparent! pt-0 pr-3 pb-8 pl-6 shadow-none! [backdrop-filter:none]! [-webkit-backdrop-filter:none]!"
          >
            <div data-slot="control-panel" className="rounded-ui-box p-3 shadow-ui-popover ui-material-menu">
              <ControlPanel open={controlPanelOpen} />
            </div>
            <FloatingNotifications open={controlPanelOpen} />
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* About Focused App Window */}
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

