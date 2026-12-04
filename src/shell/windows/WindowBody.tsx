import * as React from "react";
import { countRender } from "@/core/util/render-stats";
import { IsolatedAppFrame } from "@/shell/windows/IsolatedAppFrame";
import { useAppChrome } from "@/ui/components/elements/app-chrome";
import { type DesktopWindowInstance } from "@/ui/context/DesktopStateContext";
import type { BrowserTab } from "@/ui/context/WindowsContext";
import { useCapabilities } from "@/ui/hooks/use-capabilities";
import { WaylandAppSurface } from "@/shell/windows/WaylandAppSurface";
import { BrowserTabsSurface } from "@/shell/windows/BrowserTabsSurface";

import { WindowIdContext } from "@/ui/hooks/use-window-title";
const CalculatorApp = React.lazy(() =>
  import("@/apps/calculator/ShellCalculatorApp").then((m) => ({
    default: m.ShellCalculatorApp,
  }))
);

const PilotiDemoApp = React.lazy(() =>
  import("@/apps/piloti-demo/PilotiDemoApp").then((m) => ({
    default: m.PilotiDemoApp,
  }))
);

const SelfiesApp = React.lazy(() =>
  import("@/apps/selfies/shell-host").then((m) => ({
    default: m.ShellSelfiesApp,
  }))
);

const LogsApp = React.lazy(() =>
  import("@/apps/logs/shell-host").then((m) => ({ default: m.ShellLogsApp })),
);
const MonitorApp = React.lazy(() =>
  import("@/apps/monitor/shell-host").then((m) => ({
    default: m.ShellMonitorApp,
  }))
);

const ConsoleApp = React.lazy(() =>
  import("@/apps/console/ConsoleApp").then((m) => ({
    default: m.ConsoleApp,
  }))
);

const FilesApp = React.lazy(() =>
  import("@/apps/files/FilesApp").then((m) => ({
    default: m.FilesApp,
  }))
);

const TextsApp = React.lazy(() =>
  import("@/apps/texts/shell-host").then((m) => ({
    default: m.ShellTextsApp,
  }))
);

const ImagesApp = React.lazy(() =>
  import("@/apps/images/shell-host").then((m) => ({
    default: m.ShellImagesApp,
  }))
);

const TerminalApp = React.lazy(() =>
  import("@/apps/terminal/shell-host").then((m) => ({
    default: m.ShellTerminalApp,
  }))
);

const AppStoreApp = React.lazy(() =>
  import("@/apps/app-store/shell-host").then((m) => ({
    default: m.ShellAppStoreApp,
  }))
);

const ApplicationsApp = React.lazy(() =>
  import("@/apps/applications/shell-host").then((m) => ({
    default: m.ShellApplicationsApp,
  }))
);

const SettingsApp = React.lazy(() =>
  import("@/apps/settings/SettingsApp").then((m) => ({
    default: m.SettingsApp,
  }))
);

const LoginScreenApp = React.lazy(() =>
  import("@/apps/login/LoginScreenApp").then((m) => ({
    default: m.LoginScreenApp,
  }))
);

/** The app shown in a window, by `builtinComponent`. */
const BUILTIN_APPS: Partial<
  Record<
    NonNullable<DesktopWindowInstance["builtinComponent"]>,
    (win: DesktopWindowInstance) => React.ReactNode
  >
> = {
  "app-store": (win) => <AppStoreApp windowId={win.id} initialPayload={win.payload} />,
  applications: (win) => <ApplicationsApp windowId={win.id} initialPayload={win.payload} />,
  calculator: (win) => <CalculatorApp windowId={win.id} />,
  console: (win) => <ConsoleApp initialModule={win.payload} />,
  files: (win) => <FilesApp initialPath={win.payload} windowId={win.id} />,
  "images": (win) => <ImagesApp initialPath={win.payload} windowId={win.id} />,
  "login-screen": (win) => <LoginScreenApp windowId={win.id} />,
  "piloti-demo": () => <PilotiDemoApp />,
  selfies: (win) => <SelfiesApp windowId={win.id} />,
  settings: (win) => <SettingsApp initialPane={win.payload} />,
  "monitor": () => <MonitorApp />,
  logs: () => <LogsApp />,
  terminal: (win) => <TerminalApp initialPath={win.payload} windowId={win.id} />,
  texts: (win) => <TextsApp initialPath={win.payload} windowId={win.id} />,
};

function WindowDomReadySignal({
  windowId,
  onReady,
}: {
  windowId: string;
  onReady: (id: string) => void;
}) {
  React.useLayoutEffect(() => {
    onReady(windowId);
  }, [onReady, windowId]);
  return null;
}

/** A web window (pages or app modules), drawn with its tabs. */
export function showsBrowserTabs(win: DesktopWindowInstance, compositor: boolean): boolean {
  return Boolean(win.browserWindowId) && !(win.waylandAppId && compositor);
}

export const WindowBody = React.memo(
  function WindowBody({
    win,
    onDomReady,
    darkReaderEnabled,
    onToggleDarkReader,
  }: {
    win: DesktopWindowInstance;
    onDomReady: (id: string) => void;
    darkReaderEnabled: boolean;
    onToggleDarkReader: () => void;
  }) {
    const isCsd = useAppChrome().decorations === "client";
    const { compositor } = useCapabilities();
    countRender("WindowBody");

    if (win.waylandAppId && compositor) {
      return <WaylandAppSurface win={win} />;
    }

    if (showsBrowserTabs(win, compositor)) {
      // Its tabs' views (pages and app modules, even alone) are rendered by
      // the window manager (`BrowserTabContent`), so they survive a move.
      return <BrowserTabsSurface win={win} />;
    }

    if (win.builtinComponent && win.isolated) {
      return (
        <>
          <WindowDomReadySignal windowId={win.id} onReady={onDomReady} />
          <IsolatedAppFrame
            appId={win.builtinComponent}
            windowId={win.id}
            title={win.title}
            isCsd={isCsd}
            initialPath={win.payload}
          />
        </>
      );
    }

    const renderBuiltin = win.builtinComponent && BUILTIN_APPS[win.builtinComponent];
    if (renderBuiltin) {
      return (
        <React.Suspense fallback={null}>
          <WindowDomReadySignal windowId={win.id} onReady={onDomReady} />
          <WindowIdContext.Provider value={win.id}>{renderBuiltin(win)}</WindowIdContext.Provider>
        </React.Suspense>
      );
    }

    // In Browser Dev Mode, simulated non-Settings Wayland windows render a minimal surface card
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-ui-window p-6 text-center text-ui-label">
        <div className="text-ui-body font-semibold">{win.title}</div>
        <div className="text-ui-small text-ui-label-secondary">
          Simulated Wayland surface (`{win.waylandAppId ?? win.appId}`) ·
          Renders native Linux client under Domicile
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.darkReaderEnabled === next.darkReaderEnabled &&
    prev.win.id === next.win.id &&
    prev.win.builtinComponent === next.win.builtinComponent &&
    prev.win.payload === next.win.payload &&
    prev.win.waylandAppId === next.win.waylandAppId &&
    prev.win.browserWindowId === next.win.browserWindowId &&
    prev.win.browserUrl === next.win.browserUrl &&
    prev.win.browserIsApp === next.win.browserIsApp &&
    sameBrowserTabs(prev.win.browserTabs, next.win.browserTabs) &&
    prev.win.syncedFrame === next.win.syncedFrame &&
    prev.win.cursor === next.win.cursor &&
    prev.win.title === next.win.title &&
    prev.win.position.x === next.win.position.x &&
    prev.win.position.y === next.win.position.y &&
    prev.win.size.width === next.win.size.width &&
    prev.win.size.height === next.win.size.height &&
    prev.win.maximized === next.win.maximized &&
    prev.win.minimized === next.win.minimized
);

/** Tabs of a web window: same order, titles and icons. */
function sameBrowserTabs(a?: BrowserTab[], b?: BrowserTab[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every(
    (tab, i) =>
      tab.id === b[i].id &&
      tab.title === b[i].title &&
      tab.iconUrl === b[i].iconUrl &&
      tab.url === b[i].url
  );
}
