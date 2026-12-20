/** The shell's side of its app module windows: menus, size, and what they watch. */
import { emitShellEvent, onShellEvent, type ShellEventMap } from "@/core/windows/shell-events";
import { droppedActions, type FileDropWindowDetail } from "@/core/files/dropped-paths";
import * as React from "react";
import type { DesktopWindowInstance } from "@/ui/context/windows/types";
import { moduleInstance, resolveAppModuleByUrl } from "@/core/data/app-modules";
import { recordAppReady } from "@/core/util/perf-log";
import { publishWindowMenuState } from "@/platform/shared/app-bridge";
import {
  forgetModule,
  moduleState,
  onModuleRequest,
  onModuleState,
  sendToModule,
} from "@/platform/shared/module-ipc";
import type { Piloti } from "@/platform/shared/piloti";
import { shellWindowsKey } from "@/core/ports/shell-host";
import { toShellWindows } from "@/core/windows/shell-windows";
import { beginAppTypeahead, cancelAppTypeahead, takeAppTypeahead } from "./app-typeahead";
import { closePopupSurface, watchPopupLayer } from "@/ui/hooks/popup-layer";

type Resize = (windowId: string, patch: { size: { width: number; height: number } }) => void;

export interface ModuleChannelActions {
  resize: Resize;
  close: (windowId: string) => void;
  focus: (windowId: string) => void;
}

/** Windows change at drag rate in places; modules hear of them at most this often. */
const WINDOWS_DELAY_MS = 250;

export function useModuleChannel(
  piloti: Piloti,
  windows: readonly DesktopWindowInstance[],
  actions: ModuleChannelActions,
): void {
  const { resize } = actions;
  // `<instance>=<windowId>` pairs: changes only when module windows do.
  const key = windows
    .flatMap((w) => {
      const id = resolveAppModuleByUrl(w.browserUrl) && moduleInstance(w.browserUrl);
      return id ? [`${id}=${w.id}`] : [];
    })
    .join(" ");
  // Module windows that hold nothing else: only those take the module's size,
  // a window with other tabs keeps its own.
  const aloneKey = windows
    .filter((w) => (w.browserTabs?.length ?? 1) <= 1 && moduleInstance(w.browserUrl))
    .map((w) => w.id)
    .join(" ");
  const windowsRef = React.useRef(windows);
  windowsRef.current = windows;
  const resizeRef = React.useRef(resize);
  resizeRef.current = resize;
  const known = React.useRef(new Set<string>());
  /** Module instances with a window now. */
  const instancesRef = React.useRef<readonly string[]>([]);
  /** The size last applied, so a window the user resized stays so. */
  const sizes = React.useRef(new Map<string, string>());
  const drawn = React.useRef(new Set<string>());

  React.useEffect(() => {
    const modules = new Map(key ? key.split(" ").map((p) => p.split("=") as [string, string]) : []);
    for (const id of known.current) {
      if (modules.has(id)) continue;
      forgetModule(id);
      sizes.current.delete(id);
      drawn.current.delete(id);
      cancelAppTypeahead(id);
    }
    // A shell that was reloaded, or a state sent before the window was listed.
    for (const id of modules.keys()) {
      if (known.current.has(id)) continue;
      if (!moduleState(id)) sendToModule(piloti, { to: id, type: "sync" });
      // Keys typed before it has drawn are kept for it.
      if (!moduleState(id)?.ready) beginAppTypeahead(id);
    }
    known.current = new Set(modules.keys());
    instancesRef.current = [...modules.keys()];
    if (modules.size === 0) return;
    const alone = new Set(aloneKey ? aloneKey.split(" ") : []);

    const apply = () => {
      for (const [id, windowId] of modules) {
        const state = moduleState(id);
        if (state?.ready && !drawn.current.has(id)) {
          drawn.current.add(id);
          const typed = takeAppTypeahead(id);
          if (typed) sendToModule(piloti, { to: id, type: "typeahead", text: typed });
          const appId = windowsRef.current.find((w) => w.id === windowId)?.appId;
          if (appId) recordAppReady(appId, true);
        }
        if (state?.menu) publishWindowMenuState(windowId, state.menu);
        const size = state?.size;
        if (!alone.has(windowId)) {
          sizes.current.delete(id); // fitted again once alone
          continue;
        }
        if (!size || sizes.current.get(id) === `${size.width}x${size.height}`) continue;
        sizes.current.set(id, `${size.width}x${size.height}`);
        const titlebar = document.querySelector<HTMLElement>(`[data-window-id="${windowId}"] header`);
        resizeRef.current(windowId, {
          size: { width: size.width, height: size.height + (titlebar?.offsetHeight ?? 0) },
        });
      }
    };
    const onAppAction = (detail: ShellEventMap["piloti:app-action"]) => {
      const { windowId, actionId } = detail ?? {};
      for (const [id, module] of modules) {
        if (module === windowId && actionId) sendToModule(piloti, { to: id, type: "action", actionId });
      }
    };
    // Items dropped on a module's window: Folders takes them into its folder,
    // an editor or a viewer opens the first.
    const onFileDrop = (detail: ShellEventMap["piloti:file-drop-window"]) => {
      for (const [id, module] of modules) {
        if (module !== detail?.windowId) continue;
        for (const actionId of droppedActions(detail)) sendToModule(piloti, { to: id, type: "action", actionId });
      }
    };
    // Items dropped on a module's view: it fills the folder under the pointer.
    const onModuleDrop = (detail: ShellEventMap["piloti:file-drop-module"]) => {
      const { instance, ...drop } = detail;
      sendToModule(piloti, { to: instance, type: "drag", state: "drop", ...drop });
    };
    const offAppAction = onShellEvent("piloti:app-action", onAppAction);
    const offFileDrop = onShellEvent("piloti:file-drop-window", onFileDrop);
    const offModuleDrop = onShellEvent("piloti:file-drop-module", onModuleDrop);
    const stop = onModuleState(apply);
    apply();
    return () => {
      stop();
      offAppAction();
      offFileDrop();
      offModuleDrop();
    };
  }, [key, aloneKey, piloti]);

  // Requests: any module may ask, as any program of the session could.
  const actionsRef = React.useRef(actions);
  actionsRef.current = actions;
  const pilotiRef = React.useRef(piloti);
  pilotiRef.current = piloti;
  // One menu or popup on screen, whichever document draws it: a module's
  // closes when the shell opens one, the shell's and the other modules' when a
  // module does.
  React.useEffect(() => {
    const closeIn = (except?: string) => {
      for (const id of instancesRef.current) {
        if (id !== except) sendToModule(pilotiRef.current, { to: id, type: "close-popups" });
      }
    };
    const stopWatching = watchPopupLayer((open) => {
      if (open) closeIn();
    });
    const stopHearing = onModuleRequest((id, request) => {
      if (request.do !== "popup-opened") return;
      closePopupSurface();
      closeIn(id);
    });
    return () => {
      stopWatching();
      stopHearing();
    };
  }, []);

  React.useEffect(
    () =>
      onModuleRequest((id, request) => {
        if (request.do === "drag-window") {
          // The window manager moves the window; the shield keeps the pointer in the shell.
          emitShellEvent("piloti:module-drag-window", { instance: id, ...request });
          return;
        }
        if (request.do === "window-action") {
          emitShellEvent("piloti:module-window-action", { instance: id, action: request.action });
          return;
        }
        // Opens: `useModuleOpenRequests`; calls: `useModuleCalls`.
      }),
    [],
  );

  // Modules watching the windows: told when they change, and when they start.
  const shellWindows = React.useMemo(() => toShellWindows(windows), [windows]);
  const windowsKey = shellWindowsKey(shellWindows);
  const shellWindowsRef = React.useRef(shellWindows);
  shellWindowsRef.current = shellWindows;
  /** The windows each watcher was last sent. */
  const told = React.useRef(new Map<string, string>());
  const keyRef = React.useRef(key);
  keyRef.current = key;
  const tell = React.useCallback(() => {
    const instances = new Set(keyRef.current ? keyRef.current.split(" ").map((p) => p.split("=")[0]!) : []);
    const list = shellWindowsRef.current;
    const current = shellWindowsKey(list);
    for (const id of [...told.current.keys()]) if (!instances.has(id)) told.current.delete(id);
    for (const id of instances) {
      if (!moduleState(id)?.watch?.includes("windows")) {
        told.current.delete(id);
        continue;
      }
      if (told.current.get(id) === current) continue;
      told.current.set(id, current);
      sendToModule(piloti, { to: id, type: "windows", windows: list });
    }
  }, [piloti]);
  // A module that starts watching, or a new module window, is told at once.
  React.useEffect(() => {
    tell();
    return onModuleState(tell);
  }, [key, tell]);
  // Changes of the windows, at most every WINDOWS_DELAY_MS.
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(() => {
    if (told.current.size === 0 || timer.current !== null) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      tell();
    }, WINDOWS_DELAY_MS);
  }, [windowsKey, tell]);
  React.useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
}
