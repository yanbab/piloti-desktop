import { runShellCall } from "@/core/ports/shell-calls";
import type { ShellStateKey } from "@/core/ports/shell-state";
import { createShellContract } from "@/platform/shared/shell-contract";
import { useShellStateValues } from "@/ui/context/windows/use-module-shell-state";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { endAppDrag, followAppDrag } from "@/ui/dnd/app-drag";
import { dropFromApp } from "@/ui/dnd/drop-from-app";
import { droppedActions, type FileDropWindowDetail } from "@/core/files/dropped-paths";
import { recordAppReady } from "@/core/util/perf-log";
import { emitShellEvent } from "@/core/windows/shell-events";
import { createRoot, type Root } from "react-dom/client";
import {
  useSettingsSelector,
  useSystemBackends,
  useUpdateSettings,
  useWindowActions,
  useDesktopSettings,
} from "@/ui/context/DesktopStateContext";
import { useOpenPath } from "@/ui/hooks/use-open-path";
import {
  type AppToShellMessage,
  applyThemeToDocument,
  type ShellToAppMessage,
} from "@/platform/shared/app-bridge";
import { PilotiQueryProvider } from "@/platform/shared/query-client";
import { useShellHost } from "@/ui/hooks/use-shell-host";

export interface IsolatedAppFrameProps {
  appId: string;
  windowId: string;
  title: string;
  isCsd?: boolean;
  initialPath?: string;
  initialHash?: string;
  fallbackElement?: React.ReactNode;
}

export const IsolatedAppFrame: React.FC<IsolatedAppFrameProps> = ({
  appId,
  windowId,
  title,
  isCsd = true,
  initialPath,
  initialHash,
  fallbackElement,
}) => {
  const settings = useDesktopSettings(["accentColor", "fontMonoFamily", "fontSansFamily", "fontScale", "themeMode"]);
  const { pushNotification } = useSystemBackends();
  const {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximizeWindow,
    updateWindowGeometry,
    markWindowReady,
    launchApp,
  } = useWindowActions();

  const shell = useShellHost();
  /** The frame watches the desktop's windows (System Monitor). */
  const [watchingWindows, setWatchingWindows] = React.useState(false);
  /** The frame watches the desktop settings (Terminal). */
  const [watchingSettings, setWatchingSettings] = React.useState(false);
  const [watchingState, setWatchingState] = React.useState<ReadonlySet<ShellStateKey>>(new Set());
  const shellState = useShellStateValues();
  const desktopSettings = useSettingsSelector((v) => v.settings);
  const updateSettings = useUpdateSettings();
  const { openPath } = useOpenPath();
  const piloti = usePiloti();
  const live = React.useRef({ updateSettings, openPath, piloti });
  live.current = { updateSettings, openPath, piloti };
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const portalRootRef = React.useRef<Root | null>(null);
  const fallbackElementRef = React.useRef<React.ReactNode>(fallbackElement);
  fallbackElementRef.current = fallbackElement;

  const isHttpRuntime =
    typeof window !== "undefined" &&
    (window.location.protocol === "http:" ||
      window.location.protocol === "https:");

  const iframeSrc = React.useMemo(() => {
    if (!isHttpRuntime) return undefined;
    const url = new URL(window.location.href);
    url.searchParams.set("piloti_app", appId);
    url.searchParams.set("windowId", windowId);
    url.searchParams.set("csd", isCsd ? "1" : "0");
    if (initialPath) {
      url.searchParams.set("path", initialPath);
    }
    const hash = initialHash ? `#${initialHash.replace(/^#/, "")}` : "";
    return `${url.pathname}${url.search}${hash}`;
  }, [appId, initialHash, initialPath, isCsd, isHttpRuntime, windowId]);

  const sendThemeSync = React.useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const msg: ShellToAppMessage = {
      type: "piloti:theme-sync",
      themeMode: settings.themeMode,
      accentColor: settings.accentColor,
      fontSansFamily: settings.fontSansFamily,
      fontMonoFamily: settings.fontMonoFamily,
      fontScale: settings.fontScale,
      isCsd,
      windowId,
    };
    win.postMessage(msg, "*");
  }, [
    isCsd,
    settings.accentColor,
    settings.fontMonoFamily,
    settings.fontSansFamily,
    settings.fontScale,
    settings.themeMode,
    windowId,
  ]);

  React.useEffect(() => {
    sendThemeSync();
  }, [sendThemeSync]);

  React.useEffect(() => {
    const onAppAction = (e: Event) => {
      const detail = (e as CustomEvent<{ windowId?: string; actionId?: string }>)
        .detail;
      if (!detail || detail.windowId !== windowId || !detail.actionId) return;
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      const msg: ShellToAppMessage = {
        type: "piloti:app-action",
        actionId: detail.actionId,
      };
      win.postMessage(msg, "*");
    };
    const onFileDropWindow = (e: Event) => {
      const detail = (e as CustomEvent<FileDropWindowDetail>).detail;
      if (!detail || detail.windowId !== windowId) return;
      for (const actionId of droppedActions(detail)) {
        if (isHttpRuntime) {
          iframeRef.current?.contentWindow?.postMessage(
            { type: "piloti:app-action", actionId } satisfies ShellToAppMessage,
            "*",
          );
        } else {
          window.dispatchEvent(
            new CustomEvent("piloti:app-action", {
              detail: { windowId, actionId },
            }),
          );
        }
      }
    };
    window.addEventListener("piloti:app-action", onAppAction);
    window.addEventListener("residence:file-drop-window", onFileDropWindow);
    return () => {
      window.removeEventListener("piloti:app-action", onAppAction);
      window.removeEventListener("residence:file-drop-window", onFileDropWindow);
    };
  }, [isHttpRuntime, windowId]);

  React.useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const data = e.data as AppToShellMessage | undefined;
      if (!data || typeof data !== "object" || !("type" in data)) return;
      if (data.windowId && data.windowId !== windowId) return;

      if (data.type === "piloti:ready") {
        recordAppReady(appId, true);
        sendThemeSync();
        markWindowReady(windowId);
      } else if (data.type === "piloti:focus-window") {
        focusWindow(windowId);
      } else if (data.type === "piloti:window-control") {
        if (data.action === "close") {
          emitShellEvent("piloti:request-animated-close", { windowId: windowId });
        } else if (data.action === "minimize") minimizeWindow(windowId);
        else if (data.action === "maximize") toggleMaximizeWindow(windowId);
      } else if (data.type === "piloti:resize-window") {
        updateWindowGeometry(windowId, {
          size: { width: data.width, height: data.height },
        });
      } else if (data.type === "piloti:notify") {
        pushNotification({
          appName: title,
          summary: data.summary,
          body: data.body ?? "",
        });
      } else if (data.type === "piloti:shell-request") {
        const { request } = data;
        if (request.do === "watch-windows") setWatchingWindows(request.on);
        else if (request.do === "watch-settings") setWatchingSettings(request.on);
        else if (request.do === "watch-state")
          setWatchingState((prev) => {
            const next = new Set(prev);
            if (request.on) next.add(request.key);
            else next.delete(request.key);
            return next;
          });
        else if (request.do === "update-settings") live.current.updateSettings(request.patch);
        else if (request.do === "launch") launchApp(request.appId, { payload: request.payload });
        else if (request.do === "open")
          void live.current.openPath(request.path, { kind: request.kind, preferApp: request.preferApp });
        else if (request.do === "drop-items") {
          if (iframeRef.current) dropFromApp(live.current.piloti, iframeRef.current, request);
        } else if (request.do === "drag-items") {
          const frame = iframeRef.current;
          if (request.paths.length === 0 || !frame) endAppDrag(windowId);
          else
            followAppDrag(live.current.piloti, windowId, frame, request, (event) => {
              const msg: ShellToAppMessage = { type: "piloti:drag", ...event };
              frame.contentWindow?.postMessage(msg, "*");
            });
        } else if (request.do === "close-window") shell.closeWindow(request.windowId);
        else if (request.do === "focus-window") shell.focusWindow(request.windowId);
        else if (request.do === "call") {
          const { do: _do, ...call } = request;
          void runShellCall(createShellContract(live.current.piloti), call).then((reply) => {
            const msg: ShellToAppMessage = { type: "piloti:shell-reply", reply };
            iframeRef.current?.contentWindow?.postMessage(msg, "*");
          });
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [
    appId,
    closeWindow,
    focusWindow,
    markWindowReady,
    minimizeWindow,
    pushNotification,
    sendThemeSync,
    shell,
    launchApp,
    title,
    toggleMaximizeWindow,
    updateWindowGeometry,
    windowId,
  ]);

  React.useEffect(() => {
    if (!watchingWindows) return;
    return shell.watchWindows((windows) =>
      iframeRef.current?.contentWindow?.postMessage(
        { type: "piloti:shell-windows", windows: [...windows] } satisfies ShellToAppMessage,
        "*",
      ),
    );
  }, [shell, watchingWindows]);

  // The state the frame watches, each time it changes.
  React.useEffect(() => {
    for (const key of watchingState) {
      iframeRef.current?.contentWindow?.postMessage(
        { type: "piloti:shell-state", key, value: shellState[key] } satisfies ShellToAppMessage,
        "*",
      );
    }
  }, [shellState, watchingState]);

  React.useEffect(() => {
    if (!watchingSettings) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: "piloti:desktop-settings", settings: desktopSettings } satisfies ShellToAppMessage,
      "*",
    );
  }, [desktopSettings, watchingSettings]);

  // Fallback isolated DOM mount when running under file:// (Domicile standalone bundle)
  React.useEffect(() => {
    if (isHttpRuntime || !fallbackElementRef.current) return;
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    if (!iframe || !doc) return;

    doc.open();
    doc.write(
      '<!doctype html><html><head><meta charset="utf-8" /></head><body class="m-0 h-full w-full overflow-hidden bg-ui-window"><div id="isolated-root" class="h-full w-full"></div></body></html>',
    );
    doc.close();

    for (const node of Array.from(
      document.head.querySelectorAll('style, link[rel="stylesheet"]'),
    )) {
      doc.head.appendChild(node.cloneNode(true));
    }
    applyThemeToDocument(doc, settings);

    const mountNode = doc.getElementById("isolated-root");
    if (mountNode) {
      const root = createRoot(mountNode);
      portalRootRef.current = root;
      root.render(<PilotiQueryProvider>{fallbackElementRef.current}</PilotiQueryProvider>);
      markWindowReady(windowId);
    }

    return () => {
      portalRootRef.current?.unmount();
      portalRootRef.current = null;
    };
  }, [appId, isHttpRuntime, markWindowReady, windowId]);

  React.useEffect(() => {
    if (isHttpRuntime || !portalRootRef.current || !fallbackElement) return;
    portalRootRef.current.render(<PilotiQueryProvider>{fallbackElement}</PilotiQueryProvider>);
  }, [fallbackElement, isHttpRuntime]);

  return (
    <div
      data-drop-window-id={windowId}
      className="relative h-full w-full overflow-hidden bg-ui-window"
    >
      {isCsd && (
        <div
          data-window-drag-region=""
          onMouseEnter={() =>
            iframeRef.current?.contentWindow?.postMessage(
              { type: "piloti:app-action", actionId: "piloti:header-enter" },
              "*",
            )
          }
          onMouseLeave={() =>
            iframeRef.current?.contentWindow?.postMessage(
              { type: "piloti:app-action", actionId: "piloti:header-leave" },
              "*",
            )
          }
          className="absolute top-0 right-24 left-10 z-10 h-9"
        />
      )}
      {/* Focus shield: while unfocused, capture pointer events above the iframe so click-to-focus and edge resize work */}
      <div
        aria-hidden="true"
        data-window-focus-shield=""
        onPointerDown={() => focusWindow(windowId)}
        className="absolute inset-0 z-20 hidden group-data-[inactive]/window:block"
      />
      <iframe
        ref={iframeRef}
        src={iframeSrc}
        title={title}
        onLoad={() => {
          sendThemeSync();
          markWindowReady(windowId);
        }}
        className="h-full w-full border-0 bg-ui-window"
      />
    </div>
  );
};

