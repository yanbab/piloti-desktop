/// <reference types="@domicile-desktop/react/elements" />
import { cn } from "@/core/util/utils";
import * as React from "react";
import {
  WEBVIEW_GUEST_FOCUS_EVENT,
  WEBVIEW_LOADING_CHANGE_EVENT,
  WEBVIEW_PAGE_CHANGE_EVENT,
  WEBVIEW_RENDER_PROCESS_CHANGE_EVENT,
} from "@domicile-desktop/sdk/webview-element";
import { initAppModules, moduleDocument, moduleInstance, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { parseDragRegions, TITLEBAR_HEIGHT, type Rect } from "@/core/apps/window-controls-overlay";
import { moduleState, onModuleState, sendToModule } from "@/platform/shared/module-ipc";
import { sendToAppModule } from "@/platform/shared/desktop-integration";
import { usePiloti } from "@/platform/shared/piloti";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { DRAG_THRESHOLD } from "@/ui/fx/drag-feedback";
import { useAppChrome } from "@/ui/components/elements/app-chrome";
import { HeaderBar } from "@/ui/components/elements/header-bar";
import { isCloseOnLeft, useWindowContext, WindowControls } from "@/ui/components/ui/window";
import { BrowserNewTabButton } from "@/shell/windows/BrowserNewTabButton";
import { mayTakeKeyboard } from "@/core/windows/focus";
import { isSingleWindowApp } from "@/core/windows/single-window-apps";
import { WindowMenuButton } from "@/ui/components/elements/WindowMenuButton";
import {
  useDesktopSettings,
  useWindowActions,
  useWindowManagerSelector,
  type DesktopWindowInstance,
} from "@/ui/context/DesktopStateContext";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

void initAppModules();

/**
 * Window Controls Overlay with a module (`core/apps/window-controls-overlay.ts`):
 * tells it whether the shell's controls lie over its titlebar (not as a tab,
 * nor under a titlebar of the shell),
 * and returns where its titlebar drags the window and how tall it is, once it says.
 */
function useModuleOverlay(
  url: string | undefined,
  overlaid: boolean
): { regions: Rect[] | undefined; titlebarHeight: number | undefined } {
  const piloti = usePiloti();
  const instance = moduleInstance(url);
  const [regions, setRegions] = React.useState<Rect[] | undefined>();
  const [titlebarHeight, setTitlebarHeight] = React.useState<number | undefined>();
  const told = React.useRef<string | null>(null);
  React.useEffect(() => {
    told.current = null;
    if (!instance) return;
    const sync = () => {
      const state = moduleState(instance);
      const next = parseDragRegions(state?.dragRegions);
      setRegions((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      const height = state?.titlebarHeight;
      if (typeof height === "number" && height > 0 && height <= 96) setTitlebarHeight(Math.round(height));
      // Told once the module is listening (it has sent a state), and on change.
      // Again once it has drawn: a message sent while it started can be lost.
      const telling = `${overlaid}:${Boolean(state?.ready)}`;
      if (state && told.current !== telling) {
        told.current = telling;
        sendToModule(piloti, { to: instance, type: "overlay", visible: overlaid });
      }
    };
    sync();
    return onModuleState(sync);
  }, [instance, overlaid, piloti]);
  return { regions, titlebarHeight };
}

/** How often a module under a shell drag hears where it is. */
const MODULE_OVER_MS = 33;

/**
 * While the shell drags anything (items, a window, a divider), a layer over
 * the module's view: the engine gives each pointer move to the surface under
 * the pointer, so without it the view would take the drag and its release
 * from the shell. Items dragged over it are reported to the module, which
 * lights the folder under them (it takes the drop through `routeItemDrop`).
 * A drag started in the module itself never shows it: the shell saw no press.
 */
function DropShield({ instance }: { instance: string | null | undefined }) {
  const piloti = usePiloti();
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    let press: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) press = { x: e.clientX, y: e.clientY };
    };
    const onMove = (e: PointerEvent) => {
      if ((e.buttons & 1) === 0) {
        press = null;
        setShown(false);
        return;
      }
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_THRESHOLD) setShown(true);
    };
    const onUp = () => {
      press = null;
      setShown(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    window.addEventListener("blur", onUp);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
      window.removeEventListener("blur", onUp);
    };
  }, []);
  // A control of the module's titlebar was dragged: the window follows, and
  // the layer keeps the pointer in the shell until the release (or 15 s).
  React.useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = () => {
      clearTimeout(timer);
      setShown(false);
    };
    const onWindowDrag = (detail: ShellEventMap["piloti:module-drag-window"]) => {
      const d = detail;
      if (d.instance !== instance) return;
      clearTimeout(timer);
      if (!d.on) return setShown(false);
      setShown(true);
      timer = setTimeout(off, 15_000);
    };
    const offWindowDrag = onShellEvent("piloti:module-drag-window", onWindowDrag);
    return () => {
      offWindowDrag();
      clearTimeout(timer);
    };
  }, [instance]);
  // Items dragged over the view: the module lights its folder under them.
  React.useEffect(() => {
    if (!instance) return;
    let over = false;
    let sentAt = 0;
    const leave = () => {
      if (!over) return;
      over = false;
      sendToModule(piloti, { to: instance, type: "drag", state: "leave" });
    };
    const onDrag = (detail: ShellEventMap["piloti:file-drag"]) => {
      const rect = document
        .querySelector(`[data-module-instance="${CSS.escape(instance)}"]`)
        ?.getBoundingClientRect();
      const paths = (detail?.items ?? []).flatMap((i) => (i.path?.startsWith("/") ? [i.path] : []));
      if (!detail?.active || !rect || detail.clientX === undefined || detail.clientY === undefined) {
        leave();
        return;
      }
      const inside =
        detail.clientX >= rect.left && detail.clientX < rect.right &&
        detail.clientY >= rect.top && detail.clientY < rect.bottom;
      if (!inside || paths.length === 0) {
        leave();
        return;
      }
      const now = performance.now();
      if (over && now - sentAt < MODULE_OVER_MS) return;
      over = true;
      sentAt = now;
      sendToModule(piloti, {
        to: instance,
        type: "drag",
        state: "over",
        paths,
        x: detail.clientX - rect.left,
        y: detail.clientY - rect.top,
      });
    };
    const offDrag = onShellEvent("piloti:file-drag", onDrag);
    return () => {
      offDrag();
      leave();
    };
  }, [instance, piloti]);
  // It takes drops for the module: the engine may not list the view under it.
  return shown ? (
    <div data-drop-shield data-module-instance={instance ?? undefined} className="absolute inset-0 z-30" />
  ) : null;
}

/** A page that never says it has drawn is shown anyway (a cold start takes 5 s). */
const MODULE_DRAW_TIMEOUT_MS = 6000;

/**
 * Whether the module has drawn its first frame. It has no name until its page
 * has started: not drawn then either. Until it is, its view stays under a cover
 * of the window's colour (the engine shows a view's white first page through
 * `opacity: 0`), so a new tab appears at once instead of part by part (a new window is
 * held back the same way, whole).
 */
function useModuleDrawn(instance: string | null | undefined): boolean {
  const [drawn, setDrawn] = React.useState(() => Boolean(instance && moduleState(instance)?.ready));
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDrawn(true), MODULE_DRAW_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  React.useEffect(() => {
    if (!instance) return;
    const sync = () => {
      if (moduleState(instance)?.ready) setDrawn(true);
    };
    sync();
    return onModuleState(sync);
  }, [instance]);
  return drawn;
}

/**
 * Over the empty view of an app whose process ended: says so, and starts it
 * again in the same window, on the same document.
 */
function AppStopped({
  viewRef,
  url,
}: {
  viewRef: React.RefObject<HTMLWebViewElement | null>;
  url: string | undefined;
}) {
  const piloti = usePiloti();
  const [gone, setGone] = React.useState<string | null>(null);
  React.useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const sync = () => setGone(view.renderProcessGone ?? null);
    sync();
    view.addEventListener(WEBVIEW_RENDER_PROCESS_CHANGE_EVENT, sync);
    return () => view.removeEventListener(WEBVIEW_RENDER_PROCESS_CHANGE_EVENT, sync);
  }, [viewRef]);
  const mod = resolveAppModuleByUrl(url);
  if (!gone || !mod) return null;
  // A starting module asks what to open, as the first time.
  const reopen = () =>
    void sendToAppModule(piloti, mod.id, moduleDocument(url) ?? "")
      .catch((error: unknown) => console.warn(`[piloti] ${mod.id}: its document was not passed on`, error))
      .then(() => viewRef.current?.reload());
  return (
    <div
      role="alert"
      data-app-stopped
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-ui-window p-6 text-center text-ui-body text-ui-label"
    >
      {gone === "oom" ? _("This app ran out of memory") : _("This app stopped unexpectedly")}
      <Button size="sm" variant="secondary" onClick={reopen}>
        {_("Reopen")}
      </Button>
    </div>
  );
}

/**
 * "+" beside the window menu while the tab bar is hidden: a new tab of the
 * same app (Editor, Viewer, Terminal, Folders). Its room is reserved by
 * `hostControlInsets`.
 */
function NewTabSlot({ side, win }: { side: "left" | "right"; win: DesktopWindowInstance }) {
  const { windowButtonLayout } = useDesktopSettings(["windowButtonLayout"]);
  if (isSingleWindowApp(win.appId)) return null;
  if (side !== (isCloseOnLeft(windowButtonLayout) ? "right" : "left")) return null;
  return <BrowserNewTabButton windowId={win.id} appId={win.appId} compact />;
}

/**
 * Our own frame around an isolated app module: standard titlebar (controls,
 * window menu, title), no address bar; the module's page fills the rest.
 */
export function AppModuleSurface({
  win,
  tabbed = false,
}: {
  win: DesktopWindowInstance;
  /** As a tab: the tab bar above holds the window controls. */
  tabbed?: boolean;
}) {
  const isCsd = useAppChrome().decorations === "client";
  const windowCtx = useWindowContext();
  const { focusWindow, markWindowReady } = useWindowActions();
  const setBrowserTitle = useWindowManagerSelector((wm) => wm.setBrowserTitle, Object.is);
  const viewRef = React.useRef<HTMLWebViewElement | null>(null);
  React.useEffect(() => {
    const view = viewRef.current;
    if (!view || !win.browserWindowId) return;
    const id = win.browserWindowId;
    const sync = () => {
      const t = view.title?.trim();
      if (t && !t.startsWith("domicile://")) setBrowserTitle(id, t);
      if (view.url && !view.loading) markWindowReady(win.id);
    };
    view.addEventListener(WEBVIEW_PAGE_CHANGE_EVENT, sync);
    view.addEventListener(WEBVIEW_LOADING_CHANGE_EVENT, sync);
    sync();
    return () => {
      view.removeEventListener(WEBVIEW_PAGE_CHANGE_EVENT, sync);
      view.removeEventListener(WEBVIEW_LOADING_CHANGE_EVENT, sync);
    };
  }, [win.browserWindowId, win.id, setBrowserTitle, markWindowReady]);
  // A click in the module's page never reaches the shell: the page taking the
  // focus is what raises the window. Once another window has the focus, the
  // view lets go of it, so that the next click takes it again.
  const focusSelf = React.useRef(() => focusWindow(win.id));
  focusSelf.current = () => focusWindow(win.id);
  React.useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const onGuestFocus = () => focusSelf.current();
    view.addEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus);
    return () => view.removeEventListener(WEBVIEW_GUEST_FOCUS_EVENT, onGuestFocus);
  }, [win.browserWindowId]);
  const isFocused = useWindowManagerSelector((wm) => wm.focusedWindowId === win.id, Object.is);
  React.useEffect(() => {
    const view = viewRef.current;
    if (!isFocused && view && view === document.activeElement) view.blur();
  }, [isFocused]);
  const mod = resolveAppModuleByUrl(win.browserUrl);
  const isModule = Boolean(mod);
  React.useEffect(() => {
    const view = viewRef.current;
    if (!view || !isModule) return;
    // A module that refuses to close asks in its own window: answer "stay".
    const onDialog = (event: Event) => {
      const dialog = event as Event & { dialogType: string; dismiss: () => void };
      if (dialog.dialogType !== "beforeunload") return;
      event.preventDefault();
      dialog.dismiss();
    };
    view.addEventListener("domicile-dialog", onDialog);
    return () => view.removeEventListener("domicile-dialog", onDialog);
  }, [isModule, win.browserWindowId]);
  const { regions, titlebarHeight } = useModuleOverlay(win.browserUrl, isCsd && !tabbed);
  const drawn = useModuleDrawn(moduleInstance(win.browserUrl));
  // A view focused before its page was there may not pass the keys on, and a
  // click in a view that has the focus changes nothing: take it again once drawn.
  const focusedRef = React.useRef(isFocused);
  focusedRef.current = isFocused;
  React.useEffect(() => {
    const view = viewRef.current;
    if (!drawn || !view || !focusedRef.current) return;
    if (!mayTakeKeyboard<Node>(document.activeElement, view, document.body)) return;
    if (document.activeElement === view) view.blur();
    view.focus({ preventScroll: true });
  }, [drawn]);
  // Behind a view still loading: the colour it is about to draw.
  const background = mod?.id === "terminal" ? "bg-(--ui-terminal-background)" : "bg-ui-window";
  if (mod?.csd) {
    // The module draws its own header. The webview swallows pointer events, so
    // the shell lays window controls and drag strips over the header area:
    // where the module says (Window Controls Overlay), else at fixed places.
    // The controls sit in the module's header bar, at the same place as in the
    // shell's own: centred in its height, a standard one until it says.
    const drag = mod.drag ?? { left: 96, right: 96, height: 36 };
    const controlsHeight = titlebarHeight ?? TITLEBAR_HEIGHT;
    return (
      <div className={cn("flex h-full w-full flex-1 flex-col overflow-hidden", background)}>
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <webview
          ref={viewRef}
          data-module-view={win.id}
          data-module-instance={moduleInstance(win.browserUrl) ?? undefined}
          window={win.browserWindowId}
          resizing={windowCtx?.resizing ? "" : undefined}
          className={cn("block h-full w-full", background)}
        />
        {!drawn && <div data-module-cover className={cn("absolute inset-0 z-10", background)} />}
        <AppStopped viewRef={viewRef} url={win.browserUrl} />
        <DropShield instance={moduleInstance(win.browserUrl)} />
        {isCsd && !tabbed && (
          <>
            <div
              className="absolute top-0 left-0 z-20 flex items-center gap-1.5 pl-[9px]"
              style={{ height: controlsHeight }}
              data-window-no-drag
            >
              <WindowControls side="left" />
              {/* The window menu (the app's menus too), as in the shell's own header bars. */}
              <WindowMenuButton side="left" windowId={win.id} />
              <NewTabSlot side="left" win={win} />
            </div>
            <div
              className="absolute top-0 right-0 z-20 flex items-center gap-1.5 pr-[9px]"
              style={{ height: controlsHeight }}
              data-window-no-drag
            >
              <NewTabSlot side="right" win={win} />
              <WindowMenuButton side="right" windowId={win.id} />
              <WindowControls side="right" />
            </div>
          </>
        )}
        {regions?.length ? (
          regions.map((r, i) => (
            <div
              key={i}
              data-window-drag-region=""
              className="absolute z-10"
              style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
            />
          ))
        ) : isCsd && !tabbed ? (
          // As a tab there is no titlebar to drag: the strip would cover the page.
          <div
            data-window-drag-region=""
            className="absolute top-0 z-10"
            style={{ left: drag.left, right: drag.right, height: drag.height }}
          />
        ) : null}
      </div>
      </div>
    );
  }
  return (
    <div className={cn("relative flex h-full w-full flex-1 flex-col overflow-hidden", background)}>
      <HeaderBar>
        <HeaderBar.Title>{win.title}</HeaderBar.Title>
      </HeaderBar>
      <div className="relative min-h-0 w-full flex-1">
        <webview
          ref={viewRef}
          data-module-view={win.id}
          data-module-instance={moduleInstance(win.browserUrl) ?? undefined}
          window={win.browserWindowId}
          resizing={windowCtx?.resizing ? "" : undefined}
          className={cn("block h-full w-full", background)}
        />
        {!drawn && <div data-module-cover className={cn("absolute inset-0 z-10", background)} />}
        <AppStopped viewRef={viewRef} url={win.browserUrl} />
      </div>
      <DropShield instance={moduleInstance(win.browserUrl)} />
    </div>
  );
}
