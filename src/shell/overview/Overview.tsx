import { emitShellEvent } from "@/core/windows/shell-events";
import { followDrag, hideDragImage } from "@/ui/dnd/follow-drag";
import * as React from "react";
import { PlusIcon } from "@/ui/components/ui/symbols";
import {
  useApps,
  useWindowManager,
  type DesktopWindowInstance,
  useDesktopSettings,
  useUpdateSettings,
} from "@/ui/context/DesktopStateContext";
import {
  computeOverviewLayouts,
  overviewNeighbour,
  overviewWindowsOn,
  type OverviewDirection,
  type OverviewWindowLayout,
} from "@/shell/overview/overview-layout";
import { useWorkspaceSwitch } from "@/shell/windows/WorkspaceTransition";
import { getWorkArea } from "@/core/windows/window-presentation";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { DesktopBackgroundLayers } from "@/shell/desktop/DesktopBackgroundLayers";
import { isCloseOnLeft } from "@/ui/components/ui/window";
import { HoverCloseButton } from "@/shell/windows/HoverCloseButton";
import { useFocusTrap } from "@/ui/hooks/use-focus-trap";

function OverviewWorkspacesBar({
  windows,
  draggingWindowId,
  onClearDrag,
  onAddWorkspace,
  overviewOpen,
}: {
  windows: readonly DesktopWindowInstance[];
  draggingWindowId: string | null;
  onClearDrag: () => void;
  onAddWorkspace: () => void;
  overviewOpen: boolean;
}) {
  const settings = useDesktopSettings(["activeWorkspace", "windowButtonLayout", "workspaceCount"]);
  const updateSettings = useUpdateSettings();
  const closeOnLeft = isCloseOnLeft(settings.windowButtonLayout);
  const { moveWindowToWorkspace, removeWorkspace, setOverviewOpen } =
    useWindowManager();
  const [hoveredTarget, setHoveredTarget] = React.useState<number | "new" | null>(
    null
  );

  const screenW = typeof window !== "undefined" ? Math.max(800, window.innerWidth) : 1440;
  const screenH = typeof window !== "undefined" ? Math.max(600, window.innerHeight) : 900;

  return (
    // Its background is the menu bar's own, which grows by this height
    // (`MenuBar`): the thumbnails come out from under the bar with it.
    <div
      data-overview-strip=""
      className={cn(
        "absolute inset-x-0 top-7.5 z-201 h-28 overflow-hidden",
        !overviewOpen && "pointer-events-none",
      )}
    >
    <div
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "flex size-full items-center justify-center px-6 transition-[translate] duration-(--fx-duration-scale) ease-(--fx-ease-settle)",
        overviewOpen ? "translate-y-0 starting:-translate-y-full" : "-translate-y-full",
      )}
    >
      <div className="flex max-w-full items-center gap-4 overflow-x-auto px-3 py-2.5">
        {Array.from({ length: settings.workspaceCount }, (_, idx) => idx + 1).map(
          (ws) => {
            const active = settings.activeWorkspace === ws;
            const wsWins = windows.filter((w) => w.workspace === ws && !w.minimized);
            const dropActive = draggingWindowId !== null && hoveredTarget === ws;
            const draggedWin = draggingWindowId
              ? windows.find((w) => w.id === draggingWindowId)
              : undefined;
            const previewWin =
              dropActive && draggedWin && draggedWin.workspace !== ws ? draggedWin : null;
            const previewList = previewWin ? [...wsWins, previewWin] : wsWins;

            return (
              <div
                key={ws}
                onDragOver={(e) => {
                  if (!draggingWindowId) return;
                  e.preventDefault();
                  setHoveredTarget(ws);
                }}
                onDragLeave={() => {
                  if (hoveredTarget === ws) setHoveredTarget(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId =
                    e.dataTransfer.getData("text/piloti-window") || draggingWindowId;
                  if (droppedId) {
                    moveWindowToWorkspace(droppedId, ws);
                  }
                  setHoveredTarget(null);
                  onClearDrag();
                }}
                className="group relative flex shrink-0 items-center"
              >
                <button
                  type="button"
                  aria-label={_("Desktop %d", ws)}
                  aria-current={active || undefined}
                  data-overview-desktop={ws}
                  onClick={(e) => {
                    // Another desktop grows out of its thumbnail; the one on
                    // screen only has its windows go back to their places.
                    if (!active) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      emitShellEvent("piloti:workspace-zoom-from-thumb", {
                        left: rect.left,
                        top: rect.top,
                        width: rect.width,
                        height: rect.height,
                      });
                      updateSettings({ activeWorkspace: ws });
                    }
                    setOverviewOpen(false);
                  }}
                  className={cn(
                    "relative h-17 w-28.5 overflow-hidden rounded-lg outline-2 outline-offset-2 outline-transparent focus-visible:outline-ui-accent",
                    active
                      ? "ring-2 ring-white"
                      : "opacity-85 ring-1 ring-white/25",
                    dropActive && "ring-2 ring-ui-accent opacity-100"
                  )}
                >
                  <DesktopBackgroundLayers entrance={false} />
                  {previewList.map((w) => {
                    const isPreview = previewWin?.id === w.id;
                    const isLeaving =
                      draggingWindowId === w.id &&
                      hoveredTarget !== null &&
                      hoveredTarget !== ws;
                    const leftPct = Math.max(0, Math.min(82, (w.position.x / screenW) * 100));
                    const topPct = Math.max(6, Math.min(80, (w.position.y / screenH) * 100));
                    const widthPct = Math.max(
                      12,
                      Math.min(100 - leftPct, (w.size.width / screenW) * 100)
                    );
                    const heightPct = Math.max(
                      14,
                      Math.min(92 - topPct, (w.size.height / screenH) * 100)
                    );
                    return (
                      <span
                        key={w.id}
                        style={{
                          left: `${leftPct}%`,
                          top: `${topPct}%`,
                          width: `${widthPct}%`,
                          height: `${heightPct}%`,
                        }}
                        className={cn(
                          "pointer-events-none absolute rounded-xs border shadow-xs transition-opacity duration-150",
                          isPreview
                            ? "border-white/90 bg-ui-accent/70 ring-1 ring-ui-accent"
                            : "border-black/20 bg-ui-window dark:border-white/20",
                          isLeaving && "opacity-35",
                        )}
                      />
                    );
                  })}
                </button>

                {settings.workspaceCount > 1 && (
                  <HoverCloseButton
                    closeOnLeft={closeOnLeft}
                    aria-label={_("Close Desktop %d", ws)}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeWorkspace(ws);
                    }}
                  />
                )}
              </div>
            );
          }
        )}

        {/* Grey screen thumbnail with + next to workspaces */}
        <button
          type="button"
          aria-label={_("Add Desktop")}
          title={`${_("Add Desktop")} (N)`}
          data-overview-desktop="new"
          onDragOver={(e) => {
            if (!draggingWindowId) return;
            e.preventDefault();
            setHoveredTarget("new");
          }}
          onDragLeave={() => {
            if (hoveredTarget === "new") setHoveredTarget(null);
          }}
          onDrop={(e) => {
            e.preventDefault();
            const nextWs = settings.workspaceCount + 1;
            const droppedId =
              e.dataTransfer.getData("text/piloti-window") || draggingWindowId;
            updateSettings({ workspaceCount: nextWs });
            if (droppedId) {
              moveWindowToWorkspace(droppedId, nextWs);
            }
            setHoveredTarget(null);
            onClearDrag();
          }}
          onClick={onAddWorkspace}
          className={cn(
            "relative flex h-17 w-28.5 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-black/15 text-ui-label ring-1 ring-black/15 outline-2 outline-offset-2 outline-transparent focus-visible:outline-ui-accent dark:bg-white/15 dark:text-white/90 dark:ring-white/20",
            draggingWindowId &&
              hoveredTarget === "new" &&
              "bg-ui-accent/35 ring-2 ring-ui-accent"
          )}
        >
          {draggingWindowId && hoveredTarget === "new" && (() => {
            const dragged = windows.find((w) => w.id === draggingWindowId);
            if (!dragged) return null;
            const leftPct = Math.max(0, Math.min(82, (dragged.position.x / screenW) * 100));
            const topPct = Math.max(6, Math.min(80, (dragged.position.y / screenH) * 100));
            const widthPct = Math.max(12, Math.min(100 - leftPct, (dragged.size.width / screenW) * 100));
            const heightPct = Math.max(14, Math.min(92 - topPct, (dragged.size.height / screenH) * 100));
            return (
              <span
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  width: `${widthPct}%`,
                  height: `${heightPct}%`,
                }}
                className="pointer-events-none absolute rounded-xs border border-white/90 bg-ui-accent/70 shadow-xs"
              />
            );
          })()}
          <PlusIcon className="relative z-10 size-6" />
        </button>
      </div>
    </div>
    </div>
  );
}

const ARROWS: Record<string, OverviewDirection> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

/**
 * One window of the Overview: a transparent, interactive frame over the real
 * window, with its icon and title. It never moves: it shows once the window
 * has (almost) reached its place.
 */
function OverviewCard({
  win,
  layout,
  closeOnLeft,
  onDragging,
}: {
  win: DesktopWindowInstance;
  layout: OverviewWindowLayout;
  closeOnLeft: boolean;
  onDragging: (id: string | null) => void;
}) {
  const { getAppIconUrl } = useApps();
  const { setOverviewOpen, focusWindow, closeWindow } = useWindowManager();
  const box = [layout.targetX, layout.targetY, layout.scaledWidth, layout.scaledHeight].map(Math.round);
  const open = () => {
    setOverviewOpen(false);
    focusWindow(win.id);
  };
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={win.title}
      data-overview-window={win.id}
      draggable
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        e.stopPropagation();
        open();
      }}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/piloti-window", win.id);
        e.dataTransfer.effectAllowed = "move";
        onDragging(win.id);
        // The window itself comes along; this overlay would only show its icon.
        const surface = document.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(win.id)}"]`);
        if (!surface) return;
        hideDragImage(e.dataTransfer);
        followDrag(surface, e);
        const overlay = e.currentTarget;
        // Changing the source while the drag starts would cancel it.
        requestAnimationFrame(() => (overlay.style.opacity = "0"));
      }}
      onDragEnd={(e) => {
        e.currentTarget.style.opacity = "";
        onDragging(null);
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          e.stopPropagation();
          closeWindow(win.id);
        }
      }}
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
      style={{ left: box[0], top: box[1], width: box[2], height: box[3] }}
      className="group absolute cursor-default rounded-[10px] outline-none select-none"
    >
      {/* Keyed by its place: when the windows rearrange, it fades in again at the new one. */}
      <div
        key={box.join()}
        className="pointer-events-none absolute inset-0 flex flex-col items-center rounded-[inherit] ring-2 ring-transparent transition-opacity delay-(--fx-duration-quick) duration-(--fx-duration-fade) ease-(--fx-ease-fade) group-focus-visible:ring-3 group-focus-visible:ring-ui-accent group-hover:ring-white/85 starting:opacity-0"
      >
        <div className="absolute -bottom-11 flex flex-col items-center">
          <AppSquircleIcon
            iconName={win.iconName}
            iconUrl={win.iconUrl ?? getAppIconUrl(win.appId)}
            fallbackIconUrl={win.browserWindowId ? getAppIconUrl("browser") : undefined}
            squircle={Boolean(win.browserWindowId)}
            className="size-12"
            glyphClassName="size-7"
          />
          <span className="mt-1 max-w-50 truncate px-2 text-ui-body font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {win.title}
          </span>
        </div>
      </div>
      <HoverCloseButton
        closeOnLeft={closeOnLeft}
        tabIndex={-1}
        aria-label={_("Close")}
        onClick={(e) => {
          e.stopPropagation();
          closeWindow(win.id);
        }}
      />
    </div>
  );
}

/**
 * Overview overlay:
 * - The workspaces strip the menu bar grows by: wallpaper thumbnails, mini
 *   window layouts, add/remove, and drag-to-move windows across workspaces
 * - Over the spread-out windows (the real ones, moved by `WindowManager`),
 *   their icon, title and controls
 *
 * Keyboard: arrows go from window to window and, up, to the desktops; Enter
 * opens, Delete closes a window or removes a desktop, N or + adds a desktop.
 * Super+arrows and Super+1…9 switch desktops, as everywhere.
 */
export function Overview() {
  const settings = useDesktopSettings(["activeWorkspace", "windowButtonLayout", "workspaceCount"]);
  const { activeWorkspace, workspaceCount } = settings;
  const updateSettings = useUpdateSettings();
  const closeOnLeft = isCloseOnLeft(settings.windowButtonLayout);
  const { windows, focusedWindowId, overviewOpen, setOverviewOpen, closeWindow, removeWorkspace } =
    useWindowManager();

  const [draggingWindowId, setDraggingWindowId] = React.useState<string | null>(null);
  const overviewRef = React.useRef<HTMLDivElement | null>(null);
  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const workspaceSwitch = useWorkspaceSwitch(trackRef, overviewOpen);
  useFocusTrap(overviewRef, overviewOpen, () => setOverviewOpen(false));

  const layouts = React.useMemo(
    () =>
      computeOverviewLayouts(windows, activeWorkspace, getWorkArea(), {
        width: window.innerWidth,
        height: window.innerHeight - 30,
      }),
    [windows, activeWorkspace],
  );

  const addWorkspace = () =>
    updateSettings({ workspaceCount: workspaceCount + 1, activeWorkspace: workspaceCount + 1 });

  /** The active workspace's windows, in reading order. */
  const shown = React.useMemo(() => {
    const ids = new Set(overviewWindowsOn(windows, activeWorkspace, activeWorkspace).map((w) => w.id));
    return [...layouts.values()].filter((l) => ids.has(l.id));
  }, [windows, layouts, activeWorkspace]);

  const focusCard = (id: string | undefined) => {
    const card = id && overviewRef.current?.querySelector<HTMLElement>(`[data-overview-window="${CSS.escape(id)}"]`);
    if (card) card.focus({ preventScroll: true });
    return Boolean(card);
  };
  const focusDesktop = (desktop: number | "new") =>
    overviewRef.current?.querySelector<HTMLElement>(`[data-overview-desktop="${desktop}"]`)?.focus();

  // The selection starts on the focused window, and is found again when what
  // it was on goes away: another desktop, a window closed, a desktop removed.
  const lastIndex = React.useRef(0);
  const lastWorkspace = React.useRef(activeWorkspace);
  const started = React.useRef(false);
  const shownKey = shown.map((l) => l.id).join();
  // Strict Mode runs the effects twice, and the focus trap gives the focus back in between.
  React.useEffect(() => () => void (started.current = false), []);
  React.useEffect(() => {
    if (!overviewOpen) {
      started.current = false;
      return;
    }
    const switched = lastWorkspace.current !== activeWorkspace;
    lastWorkspace.current = activeWorkspace;
    const root = overviewRef.current;
    const active = document.activeElement;
    if (started.current) {
      if (switched && active?.matches('[data-overview-desktop]:not([data-overview-desktop="new"])')) {
        focusDesktop(activeWorkspace);
        return;
      }
      const lost = !active || active === document.body || active === root || Boolean(active.closest("[inert]"));
      if (!lost) return;
    }
    const first = !started.current || switched;
    started.current = true;
    const wanted =
      first && shown.some((l) => l.id === focusedWindowId)
        ? focusedWindowId!
        : shown[first ? 0 : Math.min(lastIndex.current, shown.length - 1)]?.id;
    if (!focusCard(wanted)) focusDesktop(activeWorkspace);
    // What is shown decides; a focus change alone must not move the selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewOpen, activeWorkspace, workspaceCount, shownKey]);

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const active = document.activeElement;
    // Not while a menu of the bar, or another panel, has the keyboard.
    if (active && active !== document.body && !overviewRef.current?.contains(active)) return;
    const card = active?.closest<HTMLElement>("[data-overview-window]")?.dataset.overviewWindow;
    const desktop = active?.closest<HTMLElement>("[data-overview-desktop]")?.dataset.overviewDesktop;
    const direction = ARROWS[e.key];

    if (e.key === "+" || e.key.toLowerCase() === "n") {
      if (!e.repeat) addWorkspace();
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (card) closeWindow(card);
      else if (desktop && desktop !== "new") removeWorkspace(Number(desktop));
      else return;
    } else if (!direction) {
      return;
    } else if (card) {
      const next = overviewNeighbour(shown, card, direction);
      if (next) focusCard(next);
      else if (direction === "up") focusDesktop(activeWorkspace);
    } else if (desktop && (direction === "left" || direction === "right")) {
      const index = desktop === "new" ? workspaceCount + 1 : Number(desktop);
      const next = Math.max(1, Math.min(workspaceCount + 1, index + (direction === "right" ? 1 : -1)));
      focusDesktop(next > workspaceCount ? "new" : next);
    } else if (direction !== "up") {
      focusCard(shown.some((l) => l.id === focusedWindowId) ? focusedWindowId! : shown[0]?.id);
    }
    e.preventDefault();
  };
  const onKeyRef = React.useRef(onKey);
  onKeyRef.current = onKey;
  React.useEffect(() => {
    if (!overviewOpen) return;
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [overviewOpen]);

  const workspaces = Array.from({ length: workspaceCount }, (_, i) => i + 1);

  return (
    // No stacking context of its own: the windows' icons go under the menu bar
    // (z-200), the strip on the part the bar grows by.
    <div
      ref={overviewRef}
      role="dialog"
      aria-modal="true"
      aria-label={_("Overview")}
      tabIndex={-1}
      onClick={() => setOverviewOpen(false)}
      onFocus={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>("[data-overview-window]")?.dataset.overviewWindow;
        if (id) lastIndex.current = shown.findIndex((l) => l.id === id);
      }}
      className={cn("absolute inset-0 outline-none", !overviewOpen && "pointer-events-none")}
    >
      <OverviewWorkspacesBar
        windows={windows}
        draggingWindowId={draggingWindowId}
        onClearDrag={() => setDraggingWindowId(null)}
        onAddWorkspace={addWorkspace}
        overviewOpen={overviewOpen}
      />

      <div
        className={cn(
          "absolute inset-x-0 top-7.5 bottom-0 z-90 overflow-hidden",
          // Gone before the windows leave their place.
          !overviewOpen && "opacity-0 transition-opacity duration-(--fx-duration-fade) ease-(--fx-ease-settle)",
        )}
      >
        <div ref={trackRef} className="absolute inset-0">
          {workspaces.map((ws) => {
            const active = ws === activeWorkspace;
            const outgoing = workspaceSwitch?.outgoing === ws && !active;
            // Leaving through a thumbnail: the new desktop's icons were never shown.
            const visible = outgoing || (active && (overviewOpen || workspaceSwitch === null));
            return (
              <div
                key={ws}
                inert={!active}
                className={cn("absolute inset-0", !visible && "invisible")}
                style={outgoing ? { translate: `${workspaceSwitch.side * 100}% 0` } : undefined}
              >
                {overviewWindowsOn(windows, ws, activeWorkspace).map((win) => {
                  const layout = layouts.get(win.id);
                  return (
                    layout && (
                      <OverviewCard
                        key={win.id}
                        win={win}
                        layout={layout}
                        closeOnLeft={closeOnLeft}
                        onDragging={setDraggingWindowId}
                      />
                    )
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
