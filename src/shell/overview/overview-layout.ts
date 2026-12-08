import type { DesktopWindowInstance } from "@/ui/context/WindowsContext";

export interface OverviewWindowLayout {
  id: string;
  targetX: number;
  targetY: number;
  scale: number;
  dx: number;
  dy: number;
  scaledWidth: number;
  scaledHeight: number;
}

export interface OverviewFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a window is on the stage: a maximized or fullscreen one fills its area,
 * whatever bounds it will restore to.
 */
export const overviewFrameOf =
  (workArea: OverviewFrame, stage: { width: number; height: number }) =>
  (win: DesktopWindowInstance): OverviewFrame => {
    if (win.fullscreen) return { x: 0, y: 0, ...stage };
    // Not measured yet: the saved bounds are all there is.
    if (win.maximized && workArea.width > 0) return workArea;
    return { ...win.position, ...win.size };
  };

export function computeOverviewColumns(count: number): number {
  if (count <= 1) return 1;
  if (count === 2) return 2;
  if (count === 3) return 3;
  if (count === 4) return 2;
  if (count <= 6) return 3;
  return 4;
}

export function computeOverviewWindowLayouts(
  windows: readonly DesktopWindowInstance[],
  viewportWidth: number,
  viewportHeight: number,
  frameOf: (win: DesktopWindowInstance) => OverviewFrame = (win) => ({ ...win.position, ...win.size }),
  bannerHeight = 114,
): Map<string, OverviewWindowLayout> {
  const result = new Map<string, OverviewWindowLayout>();
  if (windows.length === 0) return result;

  const sorted = [...windows].sort((a, b) => {
    if (a.minimized !== b.minimized) return a.minimized ? 1 : -1;
    const fa = frameOf(a);
    const fb = frameOf(b);
    const rowA = Math.round(fa.y / 140);
    const rowB = Math.round(fb.y / 140);
    if (rowA !== rowB) return rowA - rowB;
    return fa.x - fb.x;
  });

  const cols = computeOverviewColumns(sorted.length);
  const rows = Math.ceil(sorted.length / cols);
  const padX = 48;
  const padTop = bannerHeight + 28;
  const padBottom = 104;
  const gapX = 36;
  const gapY = 48;

  const availW = Math.max(320, viewportWidth - padX * 2);
  const availH = Math.max(240, viewportHeight - padTop - padBottom);
  const cellW = (availW - gapX * (cols - 1)) / cols;
  const cellH = (availH - gapY * (rows - 1)) / rows;

  sorted.forEach((win, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const frame = frameOf(win);
    const winW = Math.max(120, frame.width);
    const winH = Math.max(100, frame.height);
    const scale = Math.min(cellW / winW, cellH / winH, 0.72);
    const scaledWidth = winW * scale;
    const scaledHeight = winH * scale;
    const cellX = padX + col * (cellW + gapX);
    const cellY = padTop + row * (cellH + gapY);
    const targetX = cellX + (cellW - scaledWidth) / 2;
    const targetY = cellY + (cellH - scaledHeight) / 2;
    const dx = targetX - frame.x;
    const dy = targetY - frame.y;

    result.set(win.id, {
      id: win.id,
      targetX,
      targetY,
      scale,
      dx,
      dy,
      scaledWidth,
      scaledHeight,
    });
  });

  return result;
}

