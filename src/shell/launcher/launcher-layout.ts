import {
  FLOATING_EDGE_MARGIN,
  floatingBounds,
  floatingDragPosition,
  settleFloatingPosition,
} from "@/core/windows/floating-window";

export const MIN_LIST_HEIGHT = 180;
export const DEFAULT_LIST_HEIGHT = 360;
export const LIST_BOTTOM_MARGIN = FLOATING_EDGE_MARGIN;
export const MAGNETIC_SNAP_PX = 10;

export interface LauncherOffset {
  x: number;
  y: number;
}

export interface LauncherRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Validates a persisted list height, falling back to `DEFAULT_LIST_HEIGHT`. */
export function normalizeSavedListHeight(saved: unknown): number {
  if (typeof saved === "number" && Number.isFinite(saved) && saved >= MIN_LIST_HEIGHT) {
    return Math.round(saved);
  }
  return DEFAULT_LIST_HEIGHT;
}

/** Validates a persisted popup offset, falling back to `{ x: 0, y: 0 }`. */
export function normalizeSavedOffset(saved: unknown): LauncherOffset {
  if (
    saved &&
    typeof saved === "object" &&
    "x" in saved &&
    "y" in saved &&
    typeof saved.x === "number" &&
    Number.isFinite(saved.x) &&
    typeof saved.y === "number" &&
    Number.isFinite(saved.y)
  ) {
    return { x: Math.round(saved.x), y: Math.round(saved.y) };
  }
  return { x: 0, y: 0 };
}

/** Parses CSS `translate` (`"none"`, `"12px"`, `"12px -8px"`) into pixel offsets. */
export function parseTranslateOffset(translateValue: string): LauncherOffset {
  const trimmed = translateValue.trim();
  if (!trimmed || trimmed === "none") return { x: 0, y: 0 };
  const parts = trimmed.split(/\s+/);
  const x = Number.parseFloat(parts[0] ?? "") || 0;
  const y = Number.parseFloat(parts[1] ?? "") || 0;
  return { x, y };
}

/** Available vertical room for the results list before hitting the bottom margin. */
export function computeLauncherListRoom(
  listTop: number,
  viewportHeight: number,
  bottomMargin = LIST_BOTTOM_MARGIN,
): number {
  return Math.max(MIN_LIST_HEIGHT, Math.floor(viewportHeight - listTop - bottomMargin));
}

/** Clamps a resize drag to `[MIN_LIST_HEIGHT, maxAllowed]`. */
export function computeResizedListHeight(
  startHeight: number,
  dy: number,
  maxAllowed: number,
): number {
  const upper = Math.max(MIN_LIST_HEIGHT, Math.floor(maxAllowed));
  return Math.min(upper, Math.max(MIN_LIST_HEIGHT, Math.round(startHeight + dy)));
}

/**
 * Computes the next launcher `translate` offset: `"drag"` (edge snap and
 * rubber-band resistance), `"settle"` for a release (inside the viewport, with
 * a magnetic snap back to `{ x: 0, y: 0 }`), or `"clamp"` when only its size or
 * the screen changed (inside the viewport, and nothing else: a snap there
 * would move a launcher nobody is dragging).
 */
export function computeLauncherOffset(params: {
  baseRect: LauncherRect;
  desiredX: number;
  desiredY: number;
  viewportWidth: number;
  viewportHeight: number;
  menuBarHeight: number;
  phase: "drag" | "settle" | "clamp";
}): LauncherOffset {
  const {
    baseRect,
    desiredX,
    desiredY,
    viewportWidth,
    viewportHeight,
    menuBarHeight,
    phase,
  } = params;

  const bounds = floatingBounds({
    x: 0,
    y: menuBarHeight,
    width: viewportWidth,
    height: Math.max(0, viewportHeight - menuBarHeight),
  });
  const rect = {
    x: baseRect.left + desiredX,
    y: baseRect.top + desiredY,
    width: baseRect.width,
    height: baseRect.height,
  };
  const placed =
    phase === "drag"
      ? floatingDragPosition(rect, bounds)
      : settleFloatingPosition(rect, bounds, phase === "clamp" ? 0 : undefined);

  let nextX = Math.round(placed.x - baseRect.left);
  let nextY = Math.round(placed.y - baseRect.top);
  if (
    phase === "settle" &&
    Math.abs(nextX) <= MAGNETIC_SNAP_PX &&
    Math.abs(nextY) <= MAGNETIC_SNAP_PX
  ) {
    nextX = 0;
    nextY = 0;
  }
  return { x: nextX, y: nextY };
}

