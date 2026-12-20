/**
 * One window's frame and one of its views, memoised: a focus change redraws the
 * two windows it concerns, however many are open.
 */
import { PartBoundary } from "@/ui/components/ui/part-boundary";
import * as React from "react";
import { canResize } from "@/core/windows/tiling";
import { showsTabBarFor } from "@/core/windows/tab-bar";
import { countRender } from "@/core/util/render-stats";
import type { ResolvedScheme } from "@/core/config/color-scheme";
import { cn } from "@/core/util/utils";
import { sameData } from "@/core/windows/share-windows";
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import type { LaunchOriginRect } from "@/core/windows/launch-origin";
import type { presentationTransform, WindowPresentation } from "@/core/windows/window-presentation";
import {
  Window,
  WindowContent,
  WindowContextProvider,
  type WindowContextValue,
  type WindowHandle,
  WindowMain,
} from "@/ui/components/ui/window";
import type { BrowserTab, DesktopWindowInstance } from "@/ui/context/WindowsContext";
import { PresentationOverlay } from "@/shell/windows/PresentationOverlay";
import { ShellTitlebar, WindowAppChrome } from "@/shell/windows/WindowAppChrome";
import { SurfacePortal, SurfaceSlot } from "@/shell/windows/surface-host";
import { BrowserTabContent } from "@/shell/windows/BrowserTabsSurface";
import { WindowBody } from "@/shell/windows/WindowBody";

type FrameProps = React.ComponentProps<typeof Window>;
type SnapZone = Parameters<NonNullable<FrameProps["onSnapCommit"]>>[0];

/** What a frame asks of the window manager. One object for its whole life. */
export interface WindowFrameApi {
  setElement: (id: string, node: HTMLDivElement | null) => void;
  setHandle: (id: string, handle: WindowHandle | null) => void;
  handle: (id: string) => WindowHandle | undefined;
  publishContext: (id: string, value: WindowContextValue) => void;
  geometry: (id: string, patch: { position?: DesktopWindowInstance["position"]; size?: DesktopWindowInstance["size"] }) => void;
  snapPreview: NonNullable<FrameProps["onSnapPreviewChange"]>;
  snapCommit: (id: string, zone: SnapZone) => void;
  close: (id: string) => void;
  minimize: (id: string) => void;
  zoom: (id: string) => void;
  contextMenu: (id: string, event: React.MouseEvent<HTMLElement>) => void;
  /** A press anywhere in the window. */
  raise: (id: string) => void;
  toggleDarkReader: (id: string) => void;
}

export const WindowFrame = React.memo(function WindowFrame({
  api,
  win,
  isActiveWorkspace,
  isFocused,
  isCsd,
  isWaylandSurface,
  overview,
  overviewOpen,
  slideX = 0,
  still,
  presentation,
  presented,
  workArea,
  zIndex,
  dockRef,
  dock,
  buttonLayout,
  leftClearance,
  rightClearance,
  bottomClearance,
  loading,
  closing,
  scheme,
  deferred,
  modifierGrab,
}: {
  api: WindowFrameApi;
  win: DesktopWindowInstance;
  isActiveWorkspace: boolean;
  isFocused: boolean;
  isCsd: boolean;
  isWaylandSurface: boolean;
  overview?: { dx: number; dy: number; scale: number };
  overviewOpen: boolean;
  /** Its workspace is sliding out: drawn this many px beside the new one. */
  slideX?: number;
  /** Takes its place at once: it is off screen, or its whole workspace is moving. */
  still: boolean;
  presentation?: WindowPresentation;
  presented?: ReturnType<typeof presentationTransform>;
  workArea: { x: number; y: number; width: number; height: number };
  zIndex: number;
  dockRef: React.RefObject<Element | null> | React.RefObject<LaunchOriginRect | null>;
  dock?: { pointer: FrameProps["onDragPointer"]; drop: FrameProps["onDragDrop"] };
  buttonLayout: FrameProps["buttonLayout"];
  leftClearance: number;
  rightClearance: number;
  bottomClearance: number;
  loading: boolean;
  closing: boolean;
  /** The app's own light or dark; `undefined` follows the desktop. */
  scheme: ResolvedScheme | undefined;
  deferred: boolean;
  modifierGrab: boolean;
}) {
  countRender("WindowFrame");
  const { id } = win;
  const ref = React.useCallback((node: HTMLDivElement | null) => api.setElement(id, node), [api, id]);
  const windowRef = React.useCallback((handle: WindowHandle | null) => api.setHandle(id, handle), [api, id]);
  const onContextValue = React.useCallback((value: WindowContextValue) => api.publishContext(id, value), [api, id]);
  const resizes = canResize(win.appId);
  // Entering or leaving the Overview shows and hides a minimized window where it
  // is: flying out of the Dock would fight the move to its place.
  const wasOverviewOpen = React.useRef(overviewOpen);
  const overviewToggled = wasOverviewOpen.current !== overviewOpen;
  React.useLayoutEffect(() => {
    wasOverviewOpen.current = overviewOpen;
  });

  return (
    <Window
      data-app-id={win.appId}
      data-window-id={id}
      ref={ref}
      tabIndex={-1}
      onContextValue={onContextValue}
      windowRef={windowRef}
      position={win.position}
      // With the size, it is a resize: a tiled window stays in its half.
      onPositionChange={(position, size) => api.geometry(id, size ? { position, size } : { position })}
      size={win.size}
      onSizeChange={(size) => api.geometry(id, { size })}
      minSize={win.minSize}
      maxSize={win.maxSize}
      draggable={!win.fullscreen}
      resizable={resizes && !presentation && !win.fullscreen}
      bounds="parent"
      inactive={!isFocused}
      minimized={overviewOpen ? false : win.minimized}
      minimizeTo={dockRef as FrameProps["minimizeTo"]}
      minimizeEffect={overviewToggled ? "fade" : "scale"}
      maximized={win.maximized || Boolean(win.fullscreen)}
      buttonLayout={buttonLayout}
      maximizeInsets={
        win.fullscreen
          ? { top: 0, right: 0, bottom: 0, left: 0 }
          : { top: 0, right: rightClearance, bottom: bottomClearance, left: leftClearance }
      }
      onDragPointer={dock?.pointer}
      onDragDrop={dock?.drop}
      onSnapPreviewChange={resizes ? api.snapPreview : undefined}
      onSnapCommit={resizes ? (zone) => api.snapCommit(id, zone) : undefined}
      onClose={() => api.close(id)}
      onMinimize={() => api.minimize(id)}
      onZoom={resizes ? () => api.zoom(id) : undefined}
      onContextMenu={(e) => api.contextMenu(id, e)}
      onWheel={(e) => e.stopPropagation()}
      // Capture: a click anywhere in the window raises it, even on
      // content that stops the event (icon views, info panes).
      // Also when focused but under a shell window (About Computer).
      onPointerDownCapture={() => api.raise(id)}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        zIndex,
        transformOrigin: "top left",
        transform: overview
          ? `translate3d(${overview.dx + slideX}px, ${overview.dy}px, 0px) scale(${overview.scale})`
          : presented
            ? `translate3d(${presented.dx + slideX}px, ${presented.dy}px, 0px) scale(${presented.scale})`
            : `translate3d(${slideX}px, 0px, 0px) scale(1)`,
        transition:
          still || presentation?.animate === false
            ? "none"
            : // No opacity fade: while a window is part transparent the
              // vibrant sidebar cannot blur what is behind the window.
              fxTransition(FX_DURATION.scale, "settle", "transform"),
      }}
      className={cn(
        "contain-[layout_style] outline-none",
        win.fullscreen && "rounded-none!",
        isWaylandSurface && "bg-transparent",
        loading && "invisible opacity-0 pointer-events-none",
        (overviewOpen || slideX !== 0) && "pointer-events-none",
        closing && "pointer-events-none",
        !isActiveWorkspace && "invisible pointer-events-none",
        // The app's own light or dark (`apps/<app-id>.ini` color-scheme).
        scheme,
      )}
      aria-hidden={!isActiveWorkspace || undefined}
      data-deferred={deferred || undefined}
    >
      <WindowMain className={cn("relative", isWaylandSurface && "bg-transparent")}>
        {/* Server-Side Titlebar (SSD) */}
        {!isCsd && win.builtinComponent !== "terminal" && (
          <ShellTitlebar windowId={id} appId={win.appId} title={win.title} />
        )}

        {/* Non-interactive presentation: the presenter gets the pointer */}
        {presentation && (presentation.interactive === false || presentation.floating) && (
          <PresentationOverlay
            windowId={id}
            presentation={presentation}
            naturalSize={win.maximized ? { width: workArea.width, height: workArea.height } : win.size}
            workArea={workArea}
          />
        )}

        {/* Silent Alt / Super + Drag Full-Window Grab Overlay */}
        {modifierGrab && <div data-window-drag-region className="absolute inset-0 z-40" />}

        <WindowContent className="flex flex-col overflow-hidden">
          {/* The view is rendered apart (`WindowView`) and shown here. */}
          <SurfaceSlot surfaceId={id} className="flex min-h-0 w-full flex-1 flex-col" />
        </WindowContent>
      </WindowMain>
    </Window>
  );
},
// `presented` is worked out on each render: compared by value.
(a, b) =>
  (Object.keys(b) as Array<keyof typeof b>).every((key) =>
    key === "presented" ? sameData(a[key], b[key]) : Object.is(a[key], b[key]),
  ));

/** A view draws nothing of its window's place in the stack. */
function sameButStacking(a: DesktopWindowInstance, b: DesktopWindowInstance): boolean {
  return a === b || sameData({ ...a, zIndex: 0 }, { ...b, zIndex: 0 });
}

/** A window's own view, or (with `tab`) one of its web tabs. */
export const WindowView = React.memo(
  function WindowView({
    api,
    surfaceId,
    win,
    tab,
    context,
    isCsd,
    onDomReady,
    darkReaderEnabled,
  }: {
    api: WindowFrameApi;
    surfaceId: string;
    win: DesktopWindowInstance;
    tab?: BrowserTab;
    context: WindowContextValue | null;
    isCsd: boolean;
    onDomReady?: (id: string) => void;
    darkReaderEnabled: boolean;
  }) {
    countRender("WindowView");
    const { id } = win;
    const onToggleDarkReader = React.useCallback(() => api.toggleDarkReader(id), [api, id]);
    return (
      <SurfacePortal
        surfaceId={surfaceId}
        events={{
          onPointerDownCapture: () => api.raise(id),
          onPointerDown: (e) => api.handle(id)?.pointerDown(e),
          onDoubleClick: (e) => api.handle(id)?.doubleClick(e),
          onContextMenu: (e) => api.contextMenu(id, e),
        }}
      >
        <WindowContextProvider value={context}>
          <WindowAppChrome windowId={id} appId={win.appId} isCsd={isCsd}>
            {tab ? (
              <BrowserTabContent
                win={win}
                tab={tab}
                tabbed={showsTabBarFor(win.browserTabs?.length ?? 0, win.appId)}
                darkReaderEnabled={darkReaderEnabled}
                onToggleDarkReader={onToggleDarkReader}
              />
            ) : (
              <PartBoundary name={`window ${win.appId}`}>
                <WindowBody
                  win={win}
                  onDomReady={onDomReady!}
                  darkReaderEnabled={darkReaderEnabled}
                  onToggleDarkReader={onToggleDarkReader}
                />
              </PartBoundary>
            )}
          </WindowAppChrome>
        </WindowContextProvider>
      </SurfacePortal>
    );
  },
  (a, b) =>
    a.api === b.api &&
    a.surfaceId === b.surfaceId &&
    sameButStacking(a.win, b.win) &&
    sameData(a.tab, b.tab) &&
    a.context === b.context &&
    a.isCsd === b.isCsd &&
    a.onDomReady === b.onDomReady &&
    a.darkReaderEnabled === b.darkReaderEnabled,
);
