/**
 * Live icons: an app may replace its Dock icon with a drawing of its own
 * (Monitor shows the CPU). The drawing is an SVG document the app redraws as
 * its data changes; it is shown as an image, so it cannot run anything.
 * Cleared (`null`), the Dock shows the app's icon again.
 */

/** A bigger drawing is refused: it would be sent over a channel many times a minute. */
export const MAX_LIVE_ICON_BYTES = 16 * 1024;

const icons = new Map<string, string>();
const listeners = new Set<() => void>();
let snapshot: Record<string, string> = {};

const keyOf = (appId: string) => appId.trim().toLowerCase().replace(/\.desktop$/i, "");

const isSvgDocument = (svg: string) => /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg);

/** The `src` of an `<img>` for an SVG document. */
export const liveIconUrl = (svg: string): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

export function setAppLiveIcon(appId: string, svg: string | null): void {
  const key = keyOf(appId);
  if (!key) return;
  if (svg === null || !isSvgDocument(svg) || svg.length > MAX_LIVE_ICON_BYTES) {
    if (!icons.delete(key)) return;
  } else {
    if (icons.get(key) === svg) return;
    icons.set(key, liveIconUrl(svg));
  }
  snapshot = Object.fromEntries(icons);
  for (const listener of listeners) listener();
}

export const subscribeLiveIcons = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** App id (lower case) to the `src` of its live icon. */
export const getLiveIcons = (): Record<string, string> => snapshot;
