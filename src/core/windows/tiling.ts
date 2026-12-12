/** Maximizing and tiling to half the screen. */
import type { DesktopWindowInstance, WindowPlacement } from "@/core/windows/types";

/** The calculator's size follows its keypad: it is not maximized or tiled. */
export const canResize = (appId: string | undefined): boolean => appId !== "calculator";

type Side = "left" | "right";

export interface TilingDesktop {
  screen: { width: number; height: number };
  dock: { position?: "bottom" | "left" | "right"; size: number; autoHide: boolean };
}

const MENUBAR_HEIGHT = 30;

/** How far the Dock reaches from its edge: its tiles, padding and border. None hidden. */
export const dockReach = (size: number, autoHide: boolean): number => (autoHide ? 0 : size + 15);

/** Half of what the menu bar and the Dock leave free, touching both. */
export function tileBounds(side: Side, { screen, dock }: TilingDesktop) {
  const position = dock.position ?? "bottom";
  const reach = dockReach(dock.size, dock.autoHide);
  const bottom = position === "bottom" ? reach : 0;
  const left = position === "left" ? reach : 0;
  const right = position === "right" ? reach : 0;
  const height = Math.max(300, screen.height - MENUBAR_HEIGHT - bottom);
  const width = Math.floor(Math.max(400, screen.width - left - right) / 2);
  return {
    position: { x: side === "left" ? left : left + width, y: 0 },
    size: { width, height },
  };
}

type Rect = Pick<WindowPlacement, "position" | "size">;

/** The window on top of the other half: the one that shares the border. */
export function tiledNeighbor<
  T extends Pick<WindowPlacement, "tiled" | "minimized" | "maximized" | "workspace" | "zIndex">,
>(side: Side, workspace: number, windows: readonly T[]): T | undefined {
  const other = side === "left" ? "right" : "left";
  return windows
    .filter((w) => w.tiled === other && !w.minimized && !w.maximized && w.workspace === workspace)
    .sort((a, b) => b.zIndex - a.zIndex)[0];
}

/** How far apart two tiled edges may be and still be one border. */
const SHARED_EDGE = 12;
const LINKED_MIN_WIDTH = 200;

/**
 * The neighbor's new place when the border it shares with a tiled window is
 * dragged: `null` when `change` does not move that border.
 */
export function linkedResize(side: Side, window: Rect, change: Partial<Rect>, neighbor: Rect): Rect | null {
  if (!change.size) return null;
  const position = change.position ?? window.position;
  const oldEdge = side === "left" ? window.position.x + window.size.width : window.position.x;
  const newEdge = side === "left" ? position.x + change.size.width : position.x;
  const neighborEdge = side === "left" ? neighbor.position.x : neighbor.position.x + neighbor.size.width;
  if (newEdge === oldEdge || Math.abs(neighborEdge - oldEdge) > SHARED_EDGE) return null;
  const farEdge = side === "left" ? neighbor.position.x + neighbor.size.width : neighbor.position.x;
  const width = Math.max(LINKED_MIN_WIDTH, side === "left" ? farEdge - newEdge : newEdge - farEdge);
  return {
    position: { x: side === "left" ? farEdge - width : farEdge, y: neighbor.position.y },
    size: { width, height: neighbor.size.height },
  };
}

export const tiled = (side: Side, desktop: TilingDesktop): Partial<WindowPlacement> => ({
  ...tileBounds(side, desktop),
  tiled: side,
  maximized: false,
  fullscreen: false,
  minimized: false,
});

export const toggledMaximize = (window: WindowPlacement): Partial<WindowPlacement> => ({
  maximized: !window.maximized,
  fullscreen: false,
  minimized: false,
});

export const toggledFullscreen = (window: WindowPlacement): Partial<WindowPlacement> => ({
  fullscreen: !window.fullscreen,
  minimized: false,
});

export const ALWAYS_ON_TOP_Z_OFFSET = 50_000;
export const PRESENTATION_ABOVE_Z_OFFSET = 100_000;

/**
 * Computes effective z-indices honoring `alwaysOnTop`, `transientFor` (modal stays above parent),
 * and temporary presentation overlays (`aboveIds`).
 */
export function resolveEffectiveZIndices(
  windows: readonly Pick<DesktopWindowInstance, "id" | "zIndex" | "alwaysOnTop" | "transientFor">[],
  aboveIds?: ReadonlySet<string>,
): Map<string, number> {
  const zById = new Map<string, number>();
  for (const w of windows) {
    const offset = aboveIds?.has(w.id)
      ? PRESENTATION_ABOVE_Z_OFFSET
      : w.alwaysOnTop
        ? ALWAYS_ON_TOP_Z_OFFSET
        : 0;
    zById.set(w.id, w.zIndex + offset);
  }
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    for (const w of windows) {
      if (!w.transientFor) continue;
      const parentZ = zById.get(w.transientFor);
      if (parentZ === undefined) continue;
      const curZ = zById.get(w.id) ?? 0;
      if (curZ <= parentZ) {
        zById.set(w.id, parentZ + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return zById;
}

/** The sizes windows had before they were tiled, to give back when dragged out. */
export function createUntiledSizes() {
  const sizes = new Map<string, WindowPlacement["size"]>();
  return {
    /** Before tiling: tiling again keeps the first size. */
    keep(windowId: string, window: Pick<WindowPlacement, "size" | "tiled">): void {
      if (!window.tiled) sizes.set(windowId, window.size);
    },
    /** The size to give back, once, when a tiled window is moved. */
    takeOnMove(
      windowId: string,
      window: Pick<WindowPlacement, "tiled"> | undefined,
      change: { position?: unknown; size?: unknown },
    ): WindowPlacement["size"] | undefined {
      if (!change.position || change.size || !window?.tiled) return undefined;
      const size = sizes.get(windowId);
      sizes.delete(windowId);
      return size;
    },
  };
}
