/** What native windows ask for (size, maximize, fullscreen) and are told about their state. */
import { getWorkArea } from "@/core/windows/window-presentation";
import * as React from "react";
import { usePiloti } from "@/platform/shared/piloti";
import { useWindows } from "@domicile-desktop/react/windows";
import { type WindowRequest, WindowRequestKind, WindowState } from "@domicile-desktop/sdk/window-state";
import { clientRequestChange, type ClientRequest } from "@/core/windows/client-requests";
import { matchXdgEntryForWaylandWindow, resolveWaylandClientFrame } from "xdg-desktop-entry";
import { clampWindowBounds, followClientSize, resolveWaylandOuterConstraints } from "@/core/windows/window-bounds";
import { type AppsContextValue } from "../AppsContext";
import { type SettingsContextValue } from "../SettingsContext";
import type { ExternalWindowMeta } from "./types";
import { nextZ } from "./z-order";

/** What the window manager lends this hook. Its refs and setters never change. */
export interface UseWaylandClientHost {
  piloti: ReturnType<typeof usePiloti>;
  waylandWindows: ReturnType<typeof useWindows>;
  waylandMeta: Record<string, ExternalWindowMeta>;
  waylandMetaRef: React.MutableRefObject<Record<string, ExternalWindowMeta>>;
  setWaylandMeta: React.Dispatch<React.SetStateAction<Record<string, ExternalWindowMeta>>>;
  installedXdgAppsRef: React.MutableRefObject<AppsContextValue["installedXdgApps"]>;
  windowDecorationModeRef: React.MutableRefObject<SettingsContextValue["settings"]["windowDecorationMode"]>;
  clientWindowRequestListenersRef: React.MutableRefObject<Set<(req: WindowRequest) => void>>;
  screenWidth: number;
  screenHeight: number;
}

export function useWaylandClient(host: UseWaylandClientHost) {
  const {
    piloti,
    waylandWindows,
    waylandMeta,
    waylandMetaRef,
    setWaylandMeta,
    installedXdgAppsRef,
    windowDecorationModeRef,
    clientWindowRequestListenersRef,
    screenWidth,
    screenHeight,
  } = host;

  // A client that changes its size hints after mapping (GTK/Qt dialogs that lay
  // out late, polkit "Details") must not stay clipped in its first frame.
  const askedSizeRef = React.useRef<Map<string, { width: number; height: number }>>(new Map());
  React.useEffect(() => {
    const updates: Array<[string, { width: number; height: number }]> = [];
    for (const w of waylandWindows) {
      if (w.parent !== undefined) continue;
      const meta = waylandMetaRef.current[w.appId];
      if (!meta || meta.maximized || meta.fullscreen || meta.tiled) continue;
      const xdgMatch = matchXdgEntryForWaylandWindow(installedXdgAppsRef.current, w.desktopId);
      const decoMode = windowDecorationModeRef.current;
      const isCsd =
        decoMode === "csd" || (decoMode === "auto" && resolveWaylandClientFrame(w, xdgMatch));
      const asked = resolveWaylandOuterConstraints(w, isCsd, meta.size).defaultSize;
      const previous = askedSizeRef.current.get(w.appId) ?? null;
      askedSizeRef.current.set(w.appId, asked);
      const next = followClientSize(w, isCsd, meta.size, previous ?? asked);
      if (next) updates.push([w.appId, next]);
    }
    for (const id of Array.from(askedSizeRef.current.keys())) {
      if (!waylandWindows.some((w) => w.appId === id)) askedSizeRef.current.delete(id);
    }
    if (updates.length === 0) return;
    const area = getWorkArea();
    const dockInset = area.height > 0 ? Math.max(0, screenHeight - 30 - area.height) : 0;
    setWaylandMeta((prev) => {
      const out = { ...prev };
      for (const [id, size] of updates) {
        const cur = out[id];
        if (!cur) continue;
        const clamped = clampWindowBounds(cur.position, size, screenWidth, screenHeight, {
          topMargin: 8,
          bottomInset: dockInset + 8,
        });
        out[id] = { ...cur, size: clamped.size, position: clamped.position };
      }
      return out;
    });
  }, [waylandWindows, screenWidth, screenHeight, setWaylandMeta, installedXdgAppsRef, waylandMetaRef, windowDecorationModeRef]);

  // Listen to Wayland client window requests (Maximize / Fullscreen)
  React.useEffect(() => {
    let cancelled = false;
    let stopListening: (() => void) | undefined;

    (async () => {
      try {
        const res = await piloti.windows.requests();
        const listening = res.match({
          Ok: (v) => v,
          Err: (err) => {
            console.warn("[Piloti] windowRequests subscribe Err", err);
            return undefined;
          },
        });
        if (cancelled || !listening) return;
        stopListening = () => listening.stop();
        const reader = listening.items.getReader();

        while (!cancelled) {
          const { done, value: req } = await reader.read();
          if (done || !req || cancelled) break;
          console.info(
            "[Piloti] windowRequest",
            WindowRequestKind[req.kind] ?? req.kind,
            req
          );
          // Domicile's SDK doesn't name kinds 4 (minimize), 5 and 6 (passed on) yet.
          const kind = req.kind as number;
          const request: ClientRequest | undefined =
            req.kind === WindowRequestKind.Maximize ? "maximize"
            : req.kind === WindowRequestKind.Unmaximize ? "unmaximize"
            : req.kind === WindowRequestKind.Fullscreen ? "fullscreen"
            : req.kind === WindowRequestKind.Unfullscreen ? "unfullscreen"
            : kind === 4 ? "minimize"
            : undefined;
          if (request) {
            setWaylandMeta((prev) => {
              const cur = prev[req.appId];
              const change = cur && clientRequestChange(request, cur, nextZ);
              return change ? { ...prev, [req.appId]: { ...cur, ...change } } : prev;
            });
          }
          if (request === "unfullscreen" || kind === 5 || kind === 6) {
            for (const listener of clientWindowRequestListenersRef.current) {
              listener(req);
            }
          }
        }
      } catch (err) {
        console.warn("[Piloti] windowRequests stream error", err);
      }
    })();

    return () => {
      cancelled = true;
      stopListening?.();
    };
  }, [piloti.windows, setWaylandMeta, clientWindowRequestListenersRef]);

  const lastWaylandStateRef = React.useRef<Map<string, string>>(new Map());

  // Synchronize xdg_toplevel Tiled / Maximized / Fullscreen states so GTK4/Libadwaita CSD apps adapt cleanly
  React.useEffect(() => {
    const toplevels = waylandWindows.filter((w) => w.parent === undefined);
    const activeIds = new Set(toplevels.map((w) => w.appId));
    for (const id of Array.from(lastWaylandStateRef.current.keys())) {
      if (!activeIds.has(id)) lastWaylandStateRef.current.delete(id);
    }
    for (const w of toplevels) {
      const meta = waylandMeta[w.appId];
      const maximized = Boolean(meta?.maximized);
      const fullscreen = Boolean(meta?.fullscreen);
      const stateKey = `${maximized ? 1 : 0}:${fullscreen ? 1 : 0}`;
      if (lastWaylandStateRef.current.get(w.appId) === stateKey) continue;
      const states: WindowState[] = [
        WindowState.TiledLeft,
        WindowState.TiledRight,
        WindowState.TiledTop,
        WindowState.TiledBottom,
      ];
      if (fullscreen) {
        states.unshift(WindowState.Fullscreen);
      } else if (maximized) {
        states.unshift(WindowState.Maximized);
      }
      try {
        piloti.windows.setStates(w.appId, states);
        lastWaylandStateRef.current.set(w.appId, stateKey);
      } catch {
        // ignore
      }
    }
  }, [piloti.windows, waylandMeta, waylandWindows]);
}
