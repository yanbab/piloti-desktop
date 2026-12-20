/** Where a window of another program, or a web page, opens. */
import { computeCenteredOrCascadedPosition, type WindowRect } from "@/core/windows/cascade-position";
import type { DesktopWindowInstance, WindowPlacement } from "@/core/windows/types";
import { clampWindowBounds, clampWorkspace, type ClampWindowOptions } from "@/core/windows/window-bounds";

type Point = WindowPlacement["position"];
type Size = WindowPlacement["size"];

export interface NewWindow {
  screen: { width: number; height: number };
  /** From the saved session: wins over everything. */
  restored?: {
    x: number;
    y: number;
    width: number;
    height: number;
    workspace?: number;
    maximized?: boolean;
    fullscreen?: boolean;
    pinned?: boolean;
  };
  /** Where this app's window was last time. */
  remembered?: { position?: Point; size?: Size; workspace?: number; maximized?: boolean };
  /** What it asks for, when nothing is saved. */
  size: Size;
  /** Positions of the app's other open windows, to cascade after the last. */
  siblings: Point[];
  /** Other apps' windows on the workspace, not to open over (`computeCenteredOrCascadedPosition`). */
  occupied?: readonly WindowRect[];
  /** A dialog opens over the middle of its window. */
  parent?: { position: Point; size: Size };
  limits: ClampWindowOptions;
  /** Kept free at the bottom by the cascade (the Dock). */
  bottomInset?: number;
  workspaces: { active: number; count: number };
}

/** The places of the windows shown on `workspace`, for a new one not to cover them. */
export function occupiedBy(windows: readonly DesktopWindowInstance[] | null | undefined, workspace: number): WindowRect[] {
  return (windows ?? [])
    .filter((w) => !w.minimized && !w.transientFor && (w.pinned || w.workspace === workspace))
    .map((w) => ({ ...w.position, ...w.size }));
}

export function placeNewWindow(window: NewWindow): Omit<WindowPlacement, "zIndex"> {
  const { screen, restored, remembered, parent, workspaces } = window;
  const size = restored ? { width: restored.width, height: restored.height } : (remembered?.size ?? window.size);
  const position = restored
    ? { x: restored.x, y: restored.y }
    : parent
      ? {
          x: Math.round(parent.position.x + (parent.size.width - size.width) / 2),
          y: Math.round(parent.position.y + (parent.size.height - size.height) / 2),
        }
      : computeCenteredOrCascadedPosition(window.siblings, size, screen.width, screen.height, remembered?.position, window.bottomInset, window.occupied);
  const clamped = clampWindowBounds(position, size, screen.width, screen.height, window.limits);
  return {
    position: clamped.position,
    size: clamped.size,
    minimized: false,
    maximized: restored?.maximized ?? remembered?.maximized ?? false,
    fullscreen: restored?.fullscreen ?? false,
    pinned: restored?.pinned ?? false,
    tiled: null,
    workspace: clampWorkspace(
      restored ? restored.workspace : workspaces.active,
      workspaces.count,
    ),
  };
}
