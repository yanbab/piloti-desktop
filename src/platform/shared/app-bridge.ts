import * as React from "react";
import { ACCENT_COLORS, type AccentColorId } from "@/core/data/catalog";
import { subscribeLocale } from "@/core/util/i18n";
import type { AppDragEvent, ModuleRequest } from "@/core/apps/module-channel";
import type { ShellWindow } from "@/core/ports/shell-host";
import type { ShellReply } from "@/core/ports/shell-calls";
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { droppedActions } from "@/core/files/dropped-paths";
import { onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";

/** What an app in the demo's iframe asks the page around it, beyond a module's requests. */
export type FrameRequest =
  | ModuleRequest
  | { do: "watch-windows"; on: boolean }
  | { do: "watch-settings"; on: boolean }
  | { do: "update-settings"; patch: Partial<DesktopSettings> };

export type ShellToAppMessage =
  | {
      type: "piloti:theme-sync";
      themeMode: "dark" | "light" | "system";
      accentColor: AccentColorId;
      fontSansFamily: string;
      fontMonoFamily: string;
      fontScale: number;
      highContrast?: boolean;
      reducedMotion?: boolean;
      isCsd: boolean;
      windowId: string;
    }
  | {
      type: "piloti:app-action";
      actionId: string;
    }
  | {
      /** For a frame watching the desktop settings. */
      type: "piloti:desktop-settings";
      settings: DesktopSettings;
    }
  | {
      /** For a frame watching the desktop's windows (`ShellHost`). */
      type: "piloti:shell-windows";
      windows: ShellWindow[];
    }
  /** The answer to a `call` request of the frame. */
  | { type: "piloti:shell-reply"; reply: ShellReply }
  /** What the shell did with the frame's drag (`drag-items`). */
  | ({ type: "piloti:drag" } & AppDragEvent)
;

export type AppToShellMessage =
  | {
      type: "piloti:ready";
      windowId: string;
    }
  | {
      type: "piloti:focus-window";
      windowId: string;
    }
  | {
      type: "piloti:window-control";
      windowId: string;
      action: "close" | "minimize" | "maximize";
    }
  | {
      type: "piloti:resize-window";
      windowId: string;
      width: number;
      height: number;
    }
  | {
      type: "piloti:set-title";
      windowId: string;
      title: string;
    }
  | {
      type: "piloti:notify";
      windowId: string;
      summary: string;
      body?: string;
    }
  | {
      /** `ShellHost` for a frame: watch the windows, or act on one. */
      type: "piloti:shell-request";
      windowId: string;
      request: FrameRequest;
    }
  | {
      /** A pointer event of a drag that left the frame (`frameDragHandoff`), in the frame's coordinates. */
      type: "piloti:frame-pointer";
      windowId: string;
      kind: "move" | "up";
      x: number;
      y: number;
      buttons: number;
      altKey: boolean;
      ctrlKey: boolean;
    }


;

export function applyThemeToDocument(
  doc: Document,
  theme: {
    themeMode: "dark" | "light" | "system";
    accentColor: AccentColorId;
    fontSansFamily: string;
    fontMonoFamily: string;
    fontScale: number;
    highContrast?: boolean;
    reducedMotion?: boolean;
  },
) {
  const root = doc.documentElement;
  const isDark =
    theme.themeMode === "dark" ||
    (theme.themeMode === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", isDark);
  if (typeof theme.highContrast === "boolean") {
    root.dataset.highContrast = theme.highContrast ? "true" : "false";
  }
  if (typeof theme.reducedMotion === "boolean") {
    root.dataset.reducedMotion = theme.reducedMotion ? "true" : "false";
  }

  const accent =
    ACCENT_COLORS.find((c) => c.id === theme.accentColor) ?? ACCENT_COLORS[0]!;
  root.style.setProperty("--ui-active-accent", accent.hex);
  if (theme.fontSansFamily) {
    root.style.setProperty(
      "--font-ui",
      `"${theme.fontSansFamily}", "Adwaita Sans", "Cantarell", system-ui, sans-serif`,
    );
  }
  if (theme.fontMonoFamily) {
    root.style.setProperty(
      "--font-ui-mono",
      `"${theme.fontMonoFamily}", "Adwaita Mono", ui-monospace, monospace`,
    );
  }
}

export function postToShell(msg: AppToShellMessage) {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage(msg, "*");
}

export interface IsolatedAppBridge {
  windowId: string;
  isCsd: boolean;
  closeWindow: () => void;
  minimizeWindow: () => void;
  toggleMaximizeWindow: () => void;
  resizeWindow: (width: number, height: number) => void;
  setTitle: (title: string) => void;
  notify: (summary: string, body?: string) => void;
}

export function useIsolatedAppBridge(
  defaultWindowId = "",
  defaultIsCsd = true,
  onAction?: (actionId: string) => void,
): IsolatedAppBridge {
  const [windowId, setWindowId] = React.useState(defaultWindowId);
  const [isCsd, setIsCsd] = React.useState(defaultIsCsd);
  const [, setLocaleTick] = React.useState(0);
  React.useEffect(
    () => subscribeLocale(() => setLocaleTick((t) => t + 1)),
    [],
  );
  const onActionRef = React.useRef(onAction);
  onActionRef.current = onAction;
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const onMessage = (e: MessageEvent) => {
      const data = e.data as ShellToAppMessage | undefined;
      if (!data || typeof data !== "object" || !("type" in data)) return;
      if (data.type === "piloti:theme-sync") {
        setWindowId(data.windowId);
        setIsCsd(data.isCsd);
        applyThemeToDocument(document, data);
      } else if (data.type === "piloti:app-action") {
        onActionRef.current?.(data.actionId);
      }
    };

    const onPointerDown = () => {
      if (windowId) {
        postToShell({ type: "piloti:focus-window", windowId });
      }
    };

    const onCustomAction = (detail: ShellEventMap["piloti:app-action"]) => {
      if (!detail?.actionId) return;
      if (detail.windowId && windowId && detail.windowId !== windowId) return;
      onActionRef.current?.(detail.actionId);
    };

    // Drawn by the shell itself, an app hears of a drop on its window here; a
    // module or a frame is told by what holds it.
    const onFileDrop = (detail: ShellEventMap["piloti:file-drop-window"]) => {
      if (!windowId || detail.windowId !== windowId) return;
      for (const actionId of droppedActions(detail)) onActionRef.current?.(actionId);
    };

    window.addEventListener("message", onMessage);
    const offCustomAction = onShellEvent("piloti:app-action", onCustomAction);
    const offFileDrop = onShellEvent("piloti:file-drop-window", onFileDrop);
    window.addEventListener("pointerdown", onPointerDown, true);
    if (windowId) {
      postToShell({ type: "piloti:ready", windowId });
    }
    return () => {
      window.removeEventListener("message", onMessage);
      offCustomAction();
      offFileDrop();
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [windowId]);


  return React.useMemo<IsolatedAppBridge>(
    () => ({
      windowId,
      isCsd,
      closeWindow: () =>
        postToShell({
          type: "piloti:window-control",
          windowId,
          action: "close",
        }),
      minimizeWindow: () =>
        postToShell({
          type: "piloti:window-control",
          windowId,
          action: "minimize",
        }),
      toggleMaximizeWindow: () =>
        postToShell({
          type: "piloti:window-control",
          windowId,
          action: "maximize",
        }),
      resizeWindow: (width: number, height: number) =>
        postToShell({
          type: "piloti:resize-window",
          windowId,
          width,
          height,
        }),
      setTitle: (title: string) =>
        postToShell({ type: "piloti:set-title", windowId, title }),
      notify: (summary: string, body?: string) =>
        postToShell({ type: "piloti:notify", windowId, summary, body }),
    }),
    [isCsd, windowId],
  );
}

export interface AppMenuItemState {
  checked?: boolean;
  disabled?: boolean;
  /** Leaves the item out; its separator stays. */
  hidden?: boolean;
}

const windowMenuStateMap = new Map<string, Record<string, AppMenuItemState>>();
export const MENU_STATE_EVENT = "piloti:app-menu-state";

/**
 * Publishes per-window menu item state (checkboxes / disabled flags) so the
 * global MenuBar reflects live app state for the focused window.
 */
export function publishWindowMenuState(
  windowId: string,
  state: Record<string, AppMenuItemState>,
): void {
  if (!windowId || typeof window === "undefined") return;
  windowMenuStateMap.set(windowId, state);
  window.dispatchEvent(
    new CustomEvent(MENU_STATE_EVENT, { detail: { windowId, state } }),
  );
}

// One object while a window has published nothing, so a focus change keeps still.
const NO_MENU_STATE: Record<string, AppMenuItemState> = {};

/**
 * Subscribes to live menu item state for `windowId`.
 */
export function useWindowMenuState(
  windowId: string | null,
): Record<string, AppMenuItemState> {
  const [state, setState] = React.useState<Record<string, AppMenuItemState>>(
    () => (windowId ? (windowMenuStateMap.get(windowId) ?? NO_MENU_STATE) : NO_MENU_STATE),
  );

  React.useEffect(() => {
    setState(windowId ? (windowMenuStateMap.get(windowId) ?? NO_MENU_STATE) : NO_MENU_STATE);
    if (!windowId) return;
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ windowId?: string; state?: Record<string, AppMenuItemState> }>).detail;
      if (detail?.windowId === windowId && detail.state) {
        setState(detail.state);
      }
    };
    window.addEventListener(MENU_STATE_EVENT, onUpdate);
    return () => window.removeEventListener(MENU_STATE_EVENT, onUpdate);
  }, [windowId]);

  return state;
}


/** Menu actions chosen for `windowId`'s app. Returns stop. */
export function onAppAction(windowId: string, listener: (actionId: string) => void): () => void {
  const onEvent = (detail: ShellEventMap["piloti:app-action"]) => {
    const { windowId: to, actionId } = detail ?? {};
    if (actionId && (!to || to === windowId)) listener(actionId);
  };
  return onShellEvent("piloti:app-action", onEvent);
}

/**
 * Makes a frame's drags behave as a Linux app module's: there, Domicile gives
 * each pointer move to the surface under the pointer, so once a drag leaves
 * the app's window the app hears nothing more and the shell takes it over.
 * A browser instead keeps the pointer in the frame while the button is held.
 * So once a drag (`dragging(true)`) leaves the frame, its moves and release
 * are no longer the frame's: they go to the page, which hears them as its own.
 */
export function frameDragHandoff(windowId: string): { dragging(on: boolean): void } {
  let active = false;
  let away = false;
  const outside = (e: PointerEvent) =>
    e.clientX < 0 || e.clientY < 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight;
  const forward = (e: Event) => {
    const ev = e as PointerEvent;
    if (!active || (!away && !outside(ev))) return;
    away = ev.type === "pointermove";
    e.stopImmediatePropagation();
    postToShell({
      type: "piloti:frame-pointer",
      windowId,
      kind: ev.type === "pointermove" ? "move" : "up",
      x: ev.clientX,
      y: ev.clientY,
      buttons: ev.buttons,
      altKey: ev.altKey,
      ctrlKey: ev.ctrlKey,
    });
  };
  if (typeof window !== "undefined") {
    window.addEventListener("pointermove", forward, true);
    window.addEventListener("pointerup", forward, true);
  }
  return {
    dragging(on) {
      active = on;
      if (!on) away = false;
    },
  };
}
