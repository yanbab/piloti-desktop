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
import { computeOverviewWindowLayouts, overviewFrameOf } from "@/shell/overview/overview-layout";
import { getWorkArea } from "@/core/windows/window-presentation";
import { _ } from "@/core/util/i18n";
import { cn } from "@/core/util/utils";
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import { AppSquircleIcon } from "@/ui/components/elements/AppSymbol";
import { DesktopBackgroundLayers } from "@/shell/desktop/DesktopBackgroundLayers";
import { isCloseOnLeft } from "@/ui/components/ui/window";
import { HoverCloseButton } from "@/shell/windows/HoverCloseButton";
import { useSlideShown } from "@/ui/fx/slide";
import { useFocusTrap } from "@/ui/hooks/use-focus-trap";

export { computeOverviewColumns } from "@/shell/overview/overview-layout";

function OverviewWorkspacesBar({
  windows,
  draggingWindowId,
  onClearDrag,
  overviewOpen,
}: {
  windows: readonly DesktopWindowInstance[];
  draggingWindowId: string | null;
  onClearDrag: () => void;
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
  const shown = useSlideShown(overviewOpen);

  const screenW = typeof window !== "undefined" ? Math.max(800, window.innerWidth) : 1440;
  const screenH = typeof window !== "undefined" ? Math.max(600, window.innerHeight) : 900;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "relative flex w-full shrink-0 items-center justify-center px-6 pt-[42px] pb-3 ui-material-hud transition-[translate,opacity] duration-[var(--fx-duration-slide)] ease-[var(--fx-ease-settle)]",
        !shown && "-translate-y-[calc(100%+24px)] opacity-0",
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
                    "relative h-[68px] w-[114px] overflow-hidden rounded-[8px] outline-none",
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
                          "pointer-events-none absolute rounded-[2px] border shadow-xs transition-opacity duration-150",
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
          title={_("Add Desktop")}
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
          onClick={() =>
            updateSettings({
              workspaceCount: settings.workspaceCount + 1,
              activeWorkspace: settings.workspaceCount + 1,
            })
          }
          className={cn(
            "relative flex h-[68px] w-[114px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-black/15 text-ui-label ring-1 ring-black/15 outline-none dark:bg-white/15 dark:text-white/90 dark:ring-white/20",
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
                className="pointer-events-none absolute rounded-[2px] border border-white/90 bg-ui-accent/70 shadow-xs"
              />
            );
          })()}
          <PlusIcon className="relative z-10 size-6" />
        </button>
      </div>
    </div>
  );
}

/**
 * Overview overlay:
 * - Top workspaces strip with wallpaper thumbnails, mini window layouts, add/remove,
 *   and drag-to-move windows across workspaces
 * - Spread-out active-workspace window previews with overlapping app icon badge
 *   and title below
 */
export function Overview() {
  return <WorkspaceOverview />;
}

function WorkspaceOverview() {
  const settings = useDesktopSettings(["activeWorkspace", "windowButtonLayout", "workspaceCount"]);
  const closeOnLeft = isCloseOnLeft(settings.windowButtonLayout);
  const { getAppIconUrl } = useApps();
  const {
    windows,
    overviewOpen,
    setOverviewOpen,
    focusWindow,
    closeWindow,
  } = useWindowManager();

  const [draggingWindowId, setDraggingWindowId] = React.useState<string | null>(
    null
  );
  const overviewRef = React.useRef<HTMLDivElement | null>(null);
  const cardRefs = React.useRef<Array<HTMLDivElement | null>>([]);
  useFocusTrap(overviewRef, overviewOpen, () => setOverviewOpen(false));

  // The cards (and their icons) travel with their windows: they start on the
  // window's frame, one frame before they head for their place.
  const [arrived, setArrived] = React.useState(false);
  const [settled, setSettled] = React.useState(false);
  React.useEffect(() => {
    if (!overviewOpen) {
      setArrived(false);
      setSettled(false);
      return;
    }
    const frame = requestAnimationFrame(() => setArrived(true));
    const timer = window.setTimeout(() => setSettled(true), FX_DURATION.scale);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [overviewOpen]);

  const activeWindows = React.useMemo(
    () => windows.filter((w) => w.workspace === settings.activeWorkspace),
    [windows, settings.activeWorkspace]
  );

  const stageFrame = () =>
    overviewFrameOf(getWorkArea(), { width: window.innerWidth, height: window.innerHeight - 30 });

  const layouts = React.useMemo(() => {
    if (typeof window === "undefined") return new Map();
    const stage = { width: window.innerWidth, height: window.innerHeight - 30 };
    return computeOverviewWindowLayouts(
      activeWindows,
      stage.width,
      stage.height,
      overviewFrameOf(getWorkArea(), stage),
    );
  }, [activeWindows]);

  return (
    <div
      ref={overviewRef}
      role="dialog"
      aria-modal="true"
      aria-label={_("Overview")}
      tabIndex={-1}
      onClick={() => setOverviewOpen(false)}
      className={cn(
        // Only the cards fade (below): the workspaces strip slides in and out on its own, as the Dock does.
        "fixed inset-0 z-[90] flex flex-col overflow-hidden outline-none",
        !overviewOpen && "pointer-events-none",
      )}
    >
      <OverviewWorkspacesBar
        windows={windows}
        draggingWindowId={draggingWindowId}
        onClearDrag={() => setDraggingWindowId(null)}
        overviewOpen={overviewOpen}
      />

      {/* Transparent interactive hit overlays aligned with scaled real windows */}
      <div
        className={cn(
          "relative min-h-0 flex-1 overflow-hidden transition-opacity duration-[var(--fx-duration-overview)] ease-[var(--fx-ease-settle)] animate-in fade-in motion-reduce:animate-none",
          !overviewOpen && "opacity-0",
        )}
      >
        {activeWindows.map((win, cardIdx) => {
          const layout = layouts.get(win.id);
          if (!layout) return null;
          const resolvedIconUrl = win.iconUrl ?? getAppIconUrl(win.appId);
          // A minimized window comes from nowhere: its card waits in place.
          const from = arrived || win.minimized ? null : stageFrame()(win);
          return (
            <div
              key={win.id}
              ref={(el) => {
                cardRefs.current[cardIdx] = el;
              }}
              role="button"
              tabIndex={0}
              aria-label={win.title}
              draggable
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  setOverviewOpen(false);
                  focusWindow(win.id);
                } else if (e.key === "Delete") {
                  e.preventDefault();
                  e.stopPropagation();
                  closeWindow(win.id);
                } else if (
                  !e.metaKey &&
                  !e.ctrlKey &&
                  !e.altKey &&
                  (e.key === "ArrowRight" ||
                    e.key === "ArrowDown" ||
                    e.key === "ArrowLeft" ||
                    e.key === "ArrowUp")
                ) {
                  e.preventDefault();
                  const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
                  const count = activeWindows.length;
                  if (count > 0) {
                    const nextIdx = (cardIdx + step + count) % count;
                    cardRefs.current[nextIdx]?.focus({ preventScroll: true });
                  }
                }
              }}
              onDragStart={(e) => {
                e.dataTransfer.setData("text/piloti-window", win.id);
                e.dataTransfer.effectAllowed = "move";
                setDraggingWindowId(win.id);
                // The window itself comes along; this overlay would only show its icon.
                const surface = document.querySelector<HTMLElement>(
                  `[data-window-id="${CSS.escape(win.id)}"]`
                );
                if (!surface) return;
                hideDragImage(e.dataTransfer);
                followDrag(surface, e);
                const overlay = e.currentTarget;
                // Changing the source while the drag starts would cancel it.
                requestAnimationFrame(() => (overlay.style.opacity = "0"));
              }}
              onDragEnd={(e) => {
                e.currentTarget.style.opacity = "";
                setDraggingWindowId(null);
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
                setOverviewOpen(false);
                focusWindow(win.id);
              }}
              style={{
                left: `${from?.x ?? layout.targetX}px`,
                top: `${(from?.y ?? layout.targetY) - 114}px`,
                width: `${from?.width ?? layout.scaledWidth}px`,
                height: `${from?.height ?? layout.scaledHeight}px`,
                // As the window moves (`WindowFrame`).
                transition: ["left", "top", "width", "height"]
                  .map((property) => fxTransition(FX_DURATION.scale, "settle", property))
                  .join(", "),
              }}
              className={cn(
                "group absolute flex cursor-default flex-col items-center rounded-[10px] ring-2 ring-transparent outline-none select-none",
                settled && overviewOpen && "hover-fill:ring-white/85 focus-visible:ring-ui-accent/60",
              )}
            >
              <HoverCloseButton
                closeOnLeft={closeOnLeft}
                aria-label={_("Close")}
                onClick={(e) => {
                  e.stopPropagation();
                  closeWindow(win.id);
                }}
              />

              <div className="pointer-events-none absolute -bottom-11 flex flex-col items-center">
                <AppSquircleIcon
                  iconName={win.iconName}
                  iconUrl={resolvedIconUrl}
                  fallbackIconUrl={
                    win.browserWindowId
                      ? getAppIconUrl("browser")
                      : undefined
                  }
                  squircle={Boolean(win.browserWindowId)}
                  className="size-12"
                  glyphClassName="size-7"
                />
                <span className="mt-1 max-w-[200px] truncate px-2 text-ui-body font-medium text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {win.title}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
