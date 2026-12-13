const MENU_BAR_HEIGHT = 30;
const CASCADE_STEP = 24;
const TOP_GAP = 8;

/**
 * Where a new window opens: after the last one, where it was, or centred.
 * Past the bottom (`bottomInset`: the Dock) or the right edge, the cascade starts again from there.
 */
export function computeCenteredOrCascadedPosition(
  existingPositions: Array<{ x: number; y: number }>,
  size: { width: number; height: number },
  screenWidth: number,
  screenHeight: number,
  rememberedPosition?: { x: number; y: number },
  bottomInset = 0,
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
  return {
    x: Math.max(0, Math.round((screenWidth - size.width) / 2)),
    y: Math.max(0, Math.round((screenHeight - MENU_BAR_HEIGHT - size.height) / 2)),
  };
}
