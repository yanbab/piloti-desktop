const MENU_BAR_HEIGHT = 30;
const CASCADE_STEP = 24;
const TOP_GAP = 8;

/** A window's place on screen, as `position` and `size` give it. */
export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where a new window opens: after the last one of its app, where it was, or
 * centred. Past the bottom (`bottomInset`: the Dock) or the right edge, the
 * cascade starts again from there. Centred over other apps' windows
 * (`occupied`), it takes the free place nearest the centre instead, or the
 * one it covers least of them in.
 */
export function computeCenteredOrCascadedPosition(
  existingPositions: Array<{ x: number; y: number }>,
  size: { width: number; height: number },
  screenWidth: number,
  screenHeight: number,
  rememberedPosition?: { x: number; y: number },
  bottomInset = 0,
  occupied: readonly WindowRect[] = [],
): { x: number; y: number } {
  if (existingPositions.length > 0) {
    const last = existingPositions[existingPositions.length - 1]!;
    const x = last.x + CASCADE_STEP;
    const y = last.y + CASCADE_STEP;
    return {
      x: x + size.width > screenWidth ? Math.min(CASCADE_STEP, Math.max(0, screenWidth - size.width)) : x,
      y: y + size.height > screenHeight - MENU_BAR_HEIGHT - bottomInset ? TOP_GAP : y,
    };
  }
  if (rememberedPosition) {
    return rememberedPosition;
  }
  const centre = {
    x: Math.max(0, Math.round((screenWidth - size.width) / 2)),
    y: Math.max(0, Math.round((screenHeight - MENU_BAR_HEIGHT - size.height) / 2)),
  };
  return leastCoveringPosition(centre, size, screenWidth, screenHeight - MENU_BAR_HEIGHT - bottomInset, occupied);
}

const overlap = (a: WindowRect, b: WindowRect): number =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/**
 * `centre` when it covers no window; else the place, on a grid of
 * `CASCADE_STEP` within the work area, that covers the least of them, the
 * nearest to `centre` among equals.
 */
function leastCoveringPosition(
  centre: { x: number; y: number },
  size: { width: number; height: number },
  areaWidth: number,
  areaHeight: number,
  occupied: readonly WindowRect[],
): { x: number; y: number } {
  const covered = (x: number, y: number) =>
    occupied.reduce((sum, rect) => sum + overlap({ x, y, ...size }, rect), 0);
  let best = { ...centre, covered: covered(centre.x, centre.y), distance: 0 };
  if (best.covered === 0) return centre;
  // A gap at the screen's sides, as under the menu bar.
  const maxX = areaWidth - size.width - TOP_GAP;
  const maxY = areaHeight - size.height - TOP_GAP;
  for (let y = TOP_GAP; y <= maxY; y += CASCADE_STEP) {
    for (let x = TOP_GAP; x <= maxX; x += CASCADE_STEP) {
      const c = covered(x, y);
      if (c > best.covered) continue;
      const distance = Math.hypot(x - centre.x, y - centre.y);
      if (c < best.covered || distance < best.distance) best = { x, y, covered: c, distance };
    }
  }
  return { x: best.x, y: best.y };
}
