import * as React from "react";
import {
  CastSource,
  CastSourceKind,
  PortalAnswer,
  PortalKind,
  type FrozenDesk,
  type PortalRequest,
} from "@domicile-desktop/sdk/portal";
import { CameraIcon, MonitorIcon, VideoIcon } from "@/ui/components/ui/symbols";
import { useDesktopSettings, useWindowManagerSelector } from "@/ui/context/DesktopStateContext";
import { _ } from "@/core/util/i18n";
import { Button } from "@/ui/components/ui/button";
import { ModalSheet } from "@/ui/components/ui/modal-sheet";
import { cn } from "@/core/util/utils";

const CAMERA_CURSOR =
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='%23ffffff' stroke='%23000000' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z'/%3E%3Ccircle cx='12' cy='13' r='3' fill='%23000000'/%3E%3C/svg%3E") 12 12, crosshair`;

function DesktopCapturePicker({
  desk,
  modeLabel,
  onPickWindow,
  onPickDesktop,
  onCancel,
}: {
  desk: FrozenDesk;
  modeLabel: string;
  onPickWindow: (win: {
    id: string;
    title: string;
    waylandAppId?: string;
    browserWindowId?: string;
    position: { x: number; y: number };
    size: { width: number; height: number };
  }) => void;
  onPickDesktop: () => void;
  onCancel: () => void;
}) {
  const windows = useWindowManagerSelector((wm) => wm.windows);
  const { activeWorkspace } = useDesktopSettings(["activeWorkspace"]);
  // Where each window is drawn: a maximized one keeps its former bounds in the
  // store, and those are measured from under the menu bar.
  const visibleWindows = React.useMemo(
    () =>
      windows
        .filter((w) => !w.minimized && (w.pinned || w.workspace === activeWorkspace))
        .sort((a, b) => Number(Boolean(b.alwaysOnTop)) - Number(Boolean(a.alwaysOnTop)) || b.zIndex - a.zIndex)
        .flatMap((w) => {
          const rect = document
            .querySelector<HTMLElement>(`[data-window-id="${CSS.escape(w.id)}"]`)
            ?.getBoundingClientRect();
          if (!rect?.width || !rect.height) return [];
          return [{ ...w, position: { x: rect.left, y: rect.top }, size: { width: rect.width, height: rect.height } }];
        }),
    [windows, activeWorkspace],
  );
  const [hoveredId, setHoveredId] = React.useState<string | null>(null);
  const hovered = visibleWindows.find((w) => w.id === hoveredId) ?? null;

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  const hitTest = (clientX: number, clientY: number) => {
    const hit = visibleWindows.find(
      (w) =>
        clientX >= w.position.x &&
        clientX <= w.position.x + w.size.width &&
        clientY >= w.position.y &&
        clientY <= w.position.y + w.size.height,
    );
    setHoveredId(hit?.id ?? null);
  };

  return (
    <div
      role="dialog"
      data-slot="capture-picker"
      aria-label={modeLabel}
      style={{ cursor: CAMERA_CURSOR }}
      onPointerMove={(e) => hitTest(e.clientX, e.clientY)}
      onContextMenu={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        const hit = visibleWindows.find(
          (w) =>
            e.clientX >= w.position.x &&
            e.clientX <= w.position.x + w.size.width &&
            e.clientY >= w.position.y &&
            e.clientY <= w.position.y + w.size.height,
        );
        if (hit) onPickWindow(hit);
        else onPickDesktop();
      }}
      className="fixed inset-0 z-800 overflow-hidden select-none"
    >
      <img
        src={desk.frame}
        alt=""
        draggable={false}
        style={{
          left: desk.desk.position[0],
          top: desk.desk.position[1],
          width: desk.desk.size[0],
          height: desk.desk.size[1],
        }}
        className="pointer-events-none fixed max-w-none"
      />
      {hovered ? (
        <div
          data-slot="capture-target"
          style={{
            left: hovered.position.x,
            top: hovered.position.y,
            width: hovered.size.width,
            height: hovered.size.height,
          }}
          className="pointer-events-none fixed rounded-ui-window border-2 border-ui-accent bg-ui-accent/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)] transition-[left,top,width,height] duration-75"
        />
      ) : (
        <div className="pointer-events-none fixed inset-0 border-2 border-ui-accent/70 bg-ui-accent/5" />
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-6 flex justify-center">
        <div className="flex items-center gap-2 rounded-full bg-ui-hud-dark px-4 py-2 text-ui-body text-ui-hud-dark-label shadow-xl ring-1 ring-ui-hud-dark-border">
          <CameraIcon className="size-4 text-ui-accent" />
          <span className="font-medium">
            {hovered ? hovered.title : _("Desktop")}
          </span>
          <span className="text-ui-small opacity-70">
            · {_("Click to capture, Esc to cancel")}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ScreenshotPortalOverlay({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.Screenshot }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const { width, height, desk } = request.body;
  return (
    <DesktopCapturePicker
      desk={request.body}
      modeLabel={_("Take Screenshot")}
      onCancel={() => onAnswer(PortalAnswer.Canceled())}
      onPickDesktop={() =>
        onAnswer(PortalAnswer.Screenshot({ x: 0, y: 0, width, height }, false))
      }
      onPickWindow={(win) => {
        const scaleX = width / (desk.size[0] || 1);
        const scaleY = height / (desk.size[1] || 1);
        const x = Math.max(0, Math.round((win.position.x - desk.position[0]) * scaleX));
        const y = Math.max(0, Math.round((win.position.y - desk.position[1]) * scaleY));
        const w = Math.max(1, Math.min(width - x, Math.round(win.size.width * scaleX)));
        const h = Math.max(1, Math.min(height - y, Math.round(win.size.height * scaleY)));
        onAnswer(PortalAnswer.Screenshot({ x, y, width: w, height: h }, false));
      }}
    />
  );
}

export function ScreenCastPortalDialog({
  request,
  onAnswer,
}: {
  request: Extract<PortalRequest, { kind: PortalKind.ScreenCast }>;
  onAnswer: (ans: PortalAnswer) => void;
}) {
  const [selected, setSelected] = React.useState<Set<number>>(
    () => new Set(request.body.sources.length > 0 ? [0] : [])
  );
  if (request.body.desk) {
    const desk = request.body.desk;
    return (
      <DesktopCapturePicker
        desk={desk}
        modeLabel={_("Record Screen")}
        onCancel={() => onAnswer(PortalAnswer.Canceled())}
        onPickDesktop={() => {
          const monitor =
            request.body.sources.find((s) => s.kind === CastSourceKind.Monitor) ??
            request.body.sources[0];
          if (monitor) onAnswer(PortalAnswer.ScreenCast([monitor]));
          else onAnswer(PortalAnswer.Canceled());
        }}
        onPickWindow={(win) => {
          if (win.browserWindowId && request.body.browserWindows) {
            onAnswer(
              PortalAnswer.ScreenCast([
                CastSource.BrowserWindow({ id: win.browserWindowId, title: win.title }),
              ]),
            );
            return;
          }
          const matched = request.body.sources.find(
            (s) =>
              s.kind === CastSourceKind.Window &&
              ((win.waylandAppId && s.appId === win.waylandAppId) || s.title === win.title),
          );
          if (matched) {
            onAnswer(PortalAnswer.ScreenCast([matched]));
            return;
          }
          if (request.body.region) {
            onAnswer(
              PortalAnswer.ScreenCast([
                CastSource.Region({
                  position: [
                    Math.max(0, Math.round(win.position.x - desk.desk.position[0])),
                    Math.max(0, Math.round(win.position.y - desk.desk.position[1])),
                  ],
                  size: [Math.round(win.size.width), Math.round(win.size.height)],
                }),
              ]),
            );
            return;
          }
          const fallback =
            request.body.sources.find((s) => s.kind === CastSourceKind.Monitor) ??
            request.body.sources[0];
          if (fallback) onAnswer(PortalAnswer.ScreenCast([fallback]));
          else onAnswer(PortalAnswer.Canceled());
        }}
      />
    );
  }

  const toggleIndex = (idx: number) => {
    setSelected((prev) => {
      const next = new Set(request.body.multiple ? prev : []);
      if (prev.has(idx) && request.body.multiple) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  return (
    <ModalSheet
      scope="portal"
      size="lg"
      onDismiss={() => onAnswer(PortalAnswer.Canceled())}
    >
        <div className="mb-3 flex items-center gap-2.5">
          <VideoIcon className="size-5 text-ui-accent" />
          <div>
            <h3 className="text-ui-body font-bold">{_("Share Screen or Window")}</h3>
            <p className="text-ui-small text-ui-label-secondary">
              {_("Requested by %s", request.appId || _("Application"))}
            </p>
          </div>
        </div>

        <div className="max-h-64 space-y-1.5 overflow-y-auto py-1">
          {request.body.sources.map((src, idx) => {
            const active = selected.has(idx);
            const label =
              src.kind === CastSourceKind.Monitor
                ? `${_("Display")}: ${src.description || src.name}`
                : src.kind === CastSourceKind.Window
                  ? `${_("Window")}: ${src.title || src.appId || src.id}`
                  : src.kind === CastSourceKind.BrowserWindow
                    ? `${_("Browser")}: ${src.title}`
                    : _("Selected Region");
            const meta =
              src.kind === CastSourceKind.Monitor
                ? `${src.size[0]}×${src.size[1]}`
                : undefined;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => toggleIndex(idx)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-ui-control px-3 py-2 text-left text-ui-body transition-colors",
                  active
                    ? "bg-ui-accent text-white"
                    : "bg-ui-fill-tertiary hover-fill:bg-ui-fill-secondary"
                )}
              >
                <MonitorIcon className="size-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                {meta && (
                  <span className="shrink-0 font-mono text-ui-caption opacity-75">
                    {meta}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => onAnswer(PortalAnswer.Canceled())}
          >
            Cancel
          </Button>
          <Button
            disabled={selected.size === 0}
            onClick={() => {
              const chosen: CastSource[] = Array.from(selected)
                .map((i) => request.body.sources[i])
                .filter((source) => source !== undefined);
              onAnswer(PortalAnswer.ScreenCast(chosen));
            }}
          >
            {_("Share Selected")}
          </Button>
        </div>
    </ModalSheet>
  );
}
