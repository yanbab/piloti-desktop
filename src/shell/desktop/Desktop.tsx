import { focusBeforeLauncher } from "@/ui/context/windows/launcher-typeahead";
import { PartBoundary } from "@/ui/components/ui/part-boundary";
import * as React from "react";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { emitShellEvent, onShellEvent } from "@/core/windows/shell-events";
import { countRender } from "@/core/util/render-stats";
import { usePiloti } from "@/platform/shared/piloti";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/ui/components/ui/context-menu";
import {
  GlobalTitleTooltip,
  TooltipProvider,
} from "@/ui/components/ui/tooltip";
import {
  DesktopStateProvider,
  useApps,
  useSystemActions,
  useSystemBackendsSelector,
  useWindowActions,
  useWindowManagerSelector,
  useDesktopSettings,
  useSettingsSelector,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import { shallowEqual } from "@/ui/context/windows/window-manager-store";
import {
  canonicalizeWebUrl,
  getHostnameFallbackTitle,
  getWebAppFaviconUrl,
} from "@/core/data/web-apps";
import {
  dispatchPilotiShellCommand,
  type IncomingShellCommand,
  PILOTI_SHELL_COMMAND_HELP,
  shellCommandAnswer,
  shellCommandNumber,
  shellCommandWords,
  type PilotiShellCommandHandlers,
} from "@/shell/desktop/shell-commands";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import { connectModuleIpc, receiveModuleCommand } from "@/platform/shared/module-ipc";
import {
  installWebAppDesktopEntry,
  removeWebAppDesktopEntry,
} from "@/platform/shared/web-apps-store";
import { BackScreen, backScreenStageRef } from "@/shell/back-screen/BackScreen";
import { AltTabSwitcher } from "@/shell/overview/AltTabSwitcher";
import { ClipboardHistory } from "@/shell/clipboard/ClipboardHistory";
import { DesktopBackgroundLayers } from "./DesktopBackgroundLayers";
import { Dock } from "@/shell/dock/Dock";
import { MenuBar } from "@/shell/menubar/MenuBar";
import { NotificationToasts } from "@/shell/notifications/NotificationToasts";
import { OsdOverlay } from "@/shell/notifications/OsdOverlay";
import { useOnScreenKeyboardOpen } from "@/shell/osk/osk-store";
import { useSlidePresence } from "@/ui/fx/slide";
const AboutComputerDialog = React.lazy(() =>
  import("@/shell/dialogs/AboutComputerDialog").then((m) => ({
    default: m.AboutComputerDialog,
  }))
);
const LockScreen = React.lazy(() =>
  import("@/shell/session/LockScreen").then((m) => ({
    default: m.LockScreen,
  }))
);
const OnScreenKeyboard = React.lazy(() =>
  import("@/shell/osk/OnScreenKeyboard").then((m) => ({
    default: m.OnScreenKeyboard,
  }))
);
// Not lazy: React holds back what a Suspense fallback reveals by 300 ms, so
// the first opening showed the windows moving before the Overview itself.
import { Overview } from "@/shell/overview/Overview";
import { WindowManager } from "@/shell/windows/WindowManager";
import { installConsoleCapture } from "@/core/util/console-store";
import { _ } from "@/core/util/i18n";
import { bootElapsedMs, logBootEvent } from "@/core/util/perf-log";
import { useFileClipboard } from "@/ui/hooks/use-file-clipboard";
import { useTemplatesDirPath } from "@/ui/hooks/use-desktop-dir";
import { type WebVfsEntry } from "@/core/files/vfs-paths";
import { listFsTemplates } from "@/platform/shared/fs-bridge";
import { groupTemplates, templateLabel } from "@/core/files/templates";
import { NewFileMenuLabel } from "@/ui/components/ui/file-type-icon";
import { useVfsQuery } from "@/ui/hooks/use-vfs";
import { vfsKeys } from "@/platform/shared/vfs-query";
import { fadeRoot } from "@/ui/fx/boot-fade";
import { TextEditHost } from "@/ui/edit/TextEditHost";
import { FX_DURATION } from "@/ui/fx/motion";
const PortalDialogs = React.lazy(() =>
  import("@/shell/dialogs/PortalDialogs").then((m) => ({
    default: m.PortalDialogs,
  }))
);
const PolkitPrompt = React.lazy(() =>
  import("@/shell/dialogs/PolkitPrompt").then((m) => ({
    default: m.PolkitPrompt,
  }))
);
const PowerActionDialog = React.lazy(() =>
  import("@/shell/session/PowerActionDialog").then((m) => ({
    default: m.PowerActionDialog,
  }))
);

const NO_TEMPLATES: WebVfsEntry[] = [];

installConsoleCapture();
logBootEvent("starting shell");

function DesktopSurface() {
  const piloti = usePiloti();
  // Chrome view of settings: window drags (saved bounds) don't re-render the surface.
  const settings = useDesktopSettings(["brightness", "debugMode", "installedWebApps", "nightLight"]);
  const updateSettings = useUpdateSettings();
  const { systemServices, simulatedHardware } = useCapabilities();

  React.useEffect(() => {
    logBootEvent(`finish load shell in ${bootElapsedMs()}ms`);
    // Two frames: the first one with the desktop on it has been painted.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => logBootEvent("first desktop frame"))
    );
  }, []);

  React.useEffect(() => {
    if (settings.debugMode) logBootEvent("debug mode: ready gates and entrances are off");
  }, [settings.debugMode]);
  const {
    locked,
    idleWarningMs,
    pendingPowerAction,
    sessionExiting,
    webPowerPhase,
  } = useSystemBackendsSelector(
    (s) => ({
      locked: s.locked,
      idleWarningMs: s.idleWarningMs,
      pendingPowerAction: s.pendingPowerAction,
      sessionExiting: s.sessionExiting,
      webPowerPhase: s.webPowerPhase,
    }),
    shallowEqual,
  );
  const { powerOnSimulatedMachine } = useSystemActions();
  React.useEffect(() => {
    fadeRoot(!sessionExiting);
  }, [sessionExiting]);
  const { aboutOpen, overviewOpen, hasFullscreenWindow } = useWindowManagerSelector(
    (wm) => ({
      aboutOpen: wm.aboutOpen,
      overviewOpen: wm.overviewOpen,
      hasFullscreenWindow:
        !wm.overviewOpen &&
        wm.workspaceWindows.some((w) => !w.minimized && Boolean(w.fullscreen)),
    }),
    shallowEqual,
  );
  const { setOverviewOpen, setLauncherOpen, setControlPanelOpen, launchApp } =
    useWindowActions();

  React.useEffect(() => {
    const onDismissPopups = () => {
      setLauncherOpen(false);
      setControlPanelOpen(false);
      setOverviewOpen(false);
    };
    const offDismissPopups = onShellEvent("piloti:dismiss-popups", onDismissPopups);
    return () => {
      offDismissPopups();
    };
  }, [setControlPanelOpen, setLauncherOpen, setOverviewOpen]);

  const clipboard = useFileClipboard();

  const { xdgUserDirs } = useApps();
  const templatesDir = useTemplatesDirPath(xdgUserDirs);
  // Listed when the menu opens, not at every start (and watched only while it is open).
  const [desktopMenuOpen, setDesktopMenuOpen] = React.useState(false);
  const templates =
    useVfsQuery(vfsKeys.templates(templatesDir), desktopMenuOpen ? templatesDir : null, () =>
      listFsTemplates(piloti, templatesDir),
    ).data ?? NO_TEMPLATES;
  const templateMenu = React.useMemo(() => groupTemplates(templates, templatesDir), [templates, templatesDir]);

  const brightnessFilter =
    simulatedHardware && settings.brightness < 100
      ? `brightness(${0.45 + (settings.brightness / 100) * 0.55})`
      : undefined;

  const [lockMounted, setLockMounted] = React.useState(locked);
  React.useEffect(() => {
    if (locked) {
      setLockMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setLockMounted(false), FX_DURATION.overview + 50);
    return () => window.clearTimeout(timer);
  }, [locked]);

  const overviewMounted = useSlidePresence(overviewOpen);
  const oskOpen = useOnScreenKeyboardOpen();
  const oskMounted = useSlidePresence(oskOpen);

  return (
    <>
    {/* Above the desktop: pulling the menu bar down slides the root down to show it. */}
    <BackScreen />
    <div
      ref={backScreenStageRef}
      style={{
        filter: brightnessFilter,
      }}
      className="relative flex h-dvh w-screen flex-col overflow-hidden select-none"
    >
      <TextEditHost />

      {/* GNOME Spec / Curated Background Layers */}
      <DesktopBackgroundLayers />

      {/* Subtle Night Light Warmth Filter in Browser Dev Mode (Domicile uses hardware LUT on Linux) */}
      {settings.nightLight && simulatedHardware && (
        <div className="pointer-events-none fixed inset-0 z-45 bg-amber-500/12 mix-blend-multiply" />
      )}

      {/* Idle Blank Warning Toast */}
      {idleWarningMs !== undefined && (
        <div className="pointer-events-none fixed top-11 left-1/2 z-460 -translate-x-1/2 rounded-full bg-black/80 px-4 py-1.5 text-ui-body font-medium text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md">
          Screen will dim in {Math.max(1, Math.ceil(idleWarningMs / 1000))}s due to inactivity
        </div>
      )}

      {/* Top Menu Bar */}
      <div className={hasFullscreenWindow ? "shrink-0 hidden" : "shrink-0"}>
        <MenuBar />
      </div>

      {/* Desktop Canvas + Right-Click Context Menu + Floating Windows */}
      <ContextMenu onOpenChange={setDesktopMenuOpen}>
        <ContextMenuTrigger className="flex min-h-0 flex-1 flex-col">
          <WindowManager />
        </ContextMenuTrigger>
        <ContextMenuContent className="w-max min-w-60">
          <ContextMenuItem
            onClick={() =>
              emitShellEvent("piloti:desktop-new-folder")
            }
          >
            {_("New Folder")}
          </ContextMenuItem>
          <ContextMenuSub>
            <ContextMenuSubTrigger>{_("New…")}</ContextMenuSubTrigger>
            <ContextMenuSubContent className="min-w-44">
              <ContextMenuItem
                onClick={() =>
                  emitShellEvent("piloti:desktop-new-file")
                }
              >
                <NewFileMenuLabel fileName="Untitled.txt" label={_("New Text File")} />
              </ContextMenuItem>
              {templateMenu.top.length + templateMenu.groups.length > 0 && <ContextMenuSeparator />}
              {templateMenu.top.map((tmpl) => (
                <ContextMenuItem
                  key={tmpl.path}
                  onClick={() => emitShellEvent("piloti:desktop-new-from-template", tmpl)}
                >
                  <NewFileMenuLabel fileName={tmpl.name} label={_(templateLabel(tmpl.name))} />
                </ContextMenuItem>
              ))}
              {templateMenu.groups.map((group) => (
                <ContextMenuSub key={group.name}>
                  <ContextMenuSubTrigger>{_(group.name)}</ContextMenuSubTrigger>
                  <ContextMenuSubContent className="min-w-44">
                    {group.templates.map((tmpl) => (
                      <ContextMenuItem
                        key={tmpl.path}
                        onClick={() => emitShellEvent("piloti:desktop-new-from-template", tmpl)}
                      >
                        <NewFileMenuLabel fileName={tmpl.name} label={_(templateLabel(tmpl.name))} />
                      </ContextMenuItem>
                    ))}
                  </ContextMenuSubContent>
                </ContextMenuSub>
              ))}
            </ContextMenuSubContent>
          </ContextMenuSub>
          <ContextMenuItem
            disabled={!clipboard || clipboard.paths.length === 0}
            onClick={() =>
              emitShellEvent("piloti:desktop-paste")
            }
          >
            {_("Paste")}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            onClick={() =>
              emitShellEvent("piloti:desktop-open-terminal")
            }
          >
            {_("Open in Terminal")}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => updateSettings({ desktopIconPositions: {} })}
          >
            {_("Align Icons")}
          </ContextMenuItem>
          <ContextMenuItem
            onClick={() => launchApp("settings", { payload: "wallpaper" })}
          >
            {_("Change Wallpaper")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>

      {/* Bottom Dock */}
      <div className={hasFullscreenWindow ? "hidden" : undefined}>
        <PartBoundary name="Dock" className="fixed bottom-0 left-1/2 z-100 flex -translate-x-1/2 items-center gap-3 rounded-t-ui-box bg-ui-window p-3 text-ui-label">
          <Dock />
        </PartBoundary>
      </div>

      {/* Volume & Brightness OSD Pill */}
      <OsdOverlay />

      {/* On-screen keyboard (Keyboard menu) */}
      {oskMounted && (
        <React.Suspense fallback={null}>
          <OnScreenKeyboard open={oskOpen} />
        </React.Suspense>
      )}

      {/* What was copied (Super+Shift+V) */}
      <ClipboardHistory />

      {/* Alt+Tab Switcher */}
      <AltTabSwitcher />

      {/* Overview (Workspaces & Window Spread) */}
      {overviewMounted && (
        <PartBoundary name="Overview" className="fixed inset-0 z-100 flex flex-col items-center justify-center gap-3 bg-ui-window text-ui-label">
          <Overview />
        </PartBoundary>
      )}

      {/* XDG Desktop Portal Dialogs (Screenshot, ScreenCast, Access, PickColor) */}
      <React.Suspense fallback={null}>
        <PortalDialogs />
      </React.Suspense>

      {/* Administrator password (Piloti's polkit agent) */}
      <React.Suspense fallback={null}>
        <PolkitPrompt />
      </React.Suspense>

      {/* About Computer Dialog */}
      {aboutOpen > 0 && (
        <React.Suspense fallback={null}>
          <AboutComputerDialog />
        </React.Suspense>
      )}

      {/* Session & Power Confirmation Dialog */}
      {pendingPowerAction !== null && (
        <React.Suspense fallback={null}>
          <PowerActionDialog />
        </React.Suspense>
      )}

      {/* PAM / Compositor Lock Screen */}
      {lockMounted && (
        <React.Suspense fallback={null}>
          <LockScreen />
        </React.Suspense>
      )}

      {/* Notification Toast Banners */}
      <NotificationToasts />
      <DomicileShellCommandBridge />
      <ShellFocusAndContextGuard />
      {/* Quitting/restarting/powering off: the desktop fades out (`fadeRoot`); this only blocks input meanwhile. */}
      {sessionExiting && <div aria-hidden="true" className="fixed inset-0 z-9999" />}
      {webPowerPhase !== "active" && (
        <div className="fixed inset-0 z-9998 flex flex-col items-center justify-center gap-4 bg-black text-white select-none">
          {webPowerPhase === "restarting" ? (
            <>
              <div className="size-7 animate-spin rounded-full border-2 border-white/25 border-t-white" />
              <div className="text-ui-body font-medium text-white/80">
                {_("Restarting Piloti Desktop…")}
              </div>
            </>
          ) : (
            <>
              <div className="text-ui-body font-medium text-white/70">
                {_("Computer is turned off")}
              </div>
              <button
                type="button"
                onClick={powerOnSimulatedMachine}
                className="rounded-full border border-white/20 bg-white/10 px-5 py-2 text-ui-body font-semibold text-white transition-colors hover-fill:bg-white/20 active:bg-white/25"
              >
                {_("Power On")}
              </button>
            </>
          )}
        </div>
      )}
    </div>
    </>
  );
}

function DomicileShellCommandBridge() {
  const piloti = usePiloti();
  const settings = useDesktopSettings(["brightness", "debugMode", "installedWebApps", "nightLight"]);
  const { systemServices } = useCapabilities();
  const {
    lockSession,
    requestPowerAction,
    takeScreenshot,
    startScreenRecording,
  } = useSystemActions();
  const { launchApp, openWebUrl, setLauncherOpen, toggleOverview } =
    useWindowActions();

  const { openPath: openWithDefault } = useOpenPath();
  const openPath = (path: string) =>
    void piloti.vfs
      .stat(path)
      .catch(() => null)
      .then((stat) => openWithDefault(path, { kind: stat?.kind === "directory" ? "directory" : "file" }));

  const resolvedTheme = useSettingsSelector((v) => v.resolvedTheme);
  const updateSettings = useUpdateSettings();
  const handlersRef = React.useRef<PilotiShellCommandHandlers>({
    launchApp,
    openWebUrl,
    openPath,
    setLauncherOpen,
    toggleOverview,
    lockSession,
    requestPowerAction,
    takeScreenshot,
    startScreenRecording,
  });

  handlersRef.current = {
    launchApp,
    openWebUrl,
    openPath,
    setLauncherOpen,
    toggleOverview,
    lockSession,
    requestPowerAction,
    takeScreenshot,
    startScreenRecording,
    setTheme: (mode) => {
      const themeMode = mode !== "toggle" ? mode : resolvedTheme === "dark" ? "light" : "dark";
      updateSettings({ themeMode });
    },
    installWebApp: (rawUrl) => {
      const canonical = canonicalizeWebUrl(rawUrl);
      if (!canonical) return;
      const app = {
        id: `web:${canonical}`,
        title: getHostnameFallbackTitle(canonical) || canonical,
        url: canonical,
        iconUrl: getWebAppFaviconUrl(canonical),
        category: "Internet",
      };
      void installWebAppDesktopEntry(piloti, app);
    },
    removeWebApp: (target) => {
      const canonical = canonicalizeWebUrl(target);
      const match = (settings.installedWebApps ?? []).find(
        (w) =>
          w.id === target ||
          (canonical !== undefined &&
            (canonicalizeWebUrl(w.url) ?? w.url) === canonical)
      );
      const toRemove = match ?? { id: target, url: canonical ?? target };
      void removeWebAppDesktopEntry(piloti, toRemove);
    },
  };

  React.useEffect(() => {
    if (!systemServices) return;
    if (typeof piloti.shell?.commands !== "function") return;
    let stopped = false;
    let stopListening: (() => void) | null = null;
    const stopBridge = connectModuleIpc(piloti);

    void piloti.shell
      .commands(PILOTI_SHELL_COMMAND_HELP, [])
      .then((res) => {
        res.match({
          Ok: async (listening) => {
            if (stopped) {
              listening.stop();
              return;
            }
            stopListening = () => listening.stop();
            const reader = listening.items.getReader();
            while (!stopped) {
              const next = await reader.read();
              if (next.done) break;
              const command = next.value as unknown as IncomingShellCommand;
              const words = shellCommandWords(command);
              // App modules report their menus and size this way: not logged.
              const fromModule = receiveModuleCommand(words);
              if (!fromModule) console.info("[Piloti] shellCommand", words);
              const ran = fromModule || dispatchPilotiShellCommand(words, handlersRef.current);
              // `domicile send-shell` waits for the answer (Domicile ≥ 1.3).
              const sent = shellCommandNumber(command);
              if (sent !== undefined && typeof piloti.shell.answer === "function") {
                void piloti.shell
                  .answer(sent, shellCommandAnswer(ran, `Piloti has no command "${words.join(" ")}"`))
                  .catch(() => undefined);
              }
            }
          },
          Err: async (error) => console.warn("[Piloti] shell commands are not listened to", error),
        });
      })
      .catch((error: unknown) => console.warn("[Piloti] shell command listener stopped", error));

    return () => {
      stopped = true;
      stopBridge();
      stopListening?.();
    };
  }, [piloti, systemServices]);

  return null;
}

function ShellFocusAndContextGuard() {
  const { launcherOpen, controlPanelOpen } = useWindowManagerSelector((wm) => ({
    launcherOpen: wm.launcherOpen,
    controlPanelOpen: wm.controlPanelOpen,
  }));
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const wasPopoverOpenRef = React.useRef(false);

  React.useEffect(() => {
    const isPopoverOpen = launcherOpen || controlPanelOpen;
    if (isPopoverOpen && !wasPopoverOpenRef.current) {
      const active = focusBeforeLauncher() ?? document.activeElement;
      if (active instanceof HTMLElement && active !== document.body) {
        previousFocusRef.current = active;
      }
    } else if (!isPopoverOpen && wasPopoverOpenRef.current) {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        requestAnimationFrame(() => {
          if (prev.isConnected) {
            prev.focus({ preventScroll: true });
          }
        });
      }
    }
    wasPopoverOpenRef.current = isPopoverOpen;
  }, [launcherOpen, controlPanelOpen]);

  React.useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tagName = target.tagName;
      if (
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
    };
    window.addEventListener("contextmenu", onContextMenu);
    return () => window.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return null;
}

export function Desktop() {
  countRender("Desktop");
  return (
    <DesktopStateProvider>
      <TooltipProvider delay={320}>
        <DesktopSurface />
        <GlobalTitleTooltip />
      </TooltipProvider>
    </DesktopStateProvider>
  );
}

