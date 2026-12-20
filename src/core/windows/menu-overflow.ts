/**
 * How many of an app's menus the bar can show: all of them if they fit, else
 * as many as leave room for the button that holds the rest.
 */
export function fittingMenus({
  available,
  others,
  widths,
  overflowWidth,
  gap,
}: {
  /** The bar's width, and what its other entries take of it, gaps included. */
  available: number;
  others: number;
  widths: readonly number[];
  overflowWidth: number;
  gap: number;
}): number {
  const room = available - others;
  const total = widths.reduce((sum, width) => sum + width + gap, 0);
  if (total <= room) return widths.length;
  let used = overflowWidth + gap;
  let count = 0;
  while (count < widths.length && used + widths[count]! + gap <= room) {
    used += widths[count]! + gap;
    count += 1;
  }
  return count;
}

/**
 * Splits the bar's menus (in order, after the app name) into those drawn and
 * those under "»": the overflow always takes the END of the list.
 */
export function splitMenus<T>(menus: readonly T[], shown: number): { visible: T[]; hidden: T[] } {
  const count = Math.max(0, Math.min(shown, menus.length));
  return { visible: menus.slice(0, count), hidden: menus.slice(count) };
}
