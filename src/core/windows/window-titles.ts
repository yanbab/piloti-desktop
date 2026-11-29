/**
 * What each shell window is showing (document, folder, page): the title apps
 * give with `useWindowTitle`, which replaces the app's name in window lists.
 */
const titles = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;

export function setWindowTitle(windowId: string, title: string | undefined): void {
  const next = title?.trim() || undefined;
  if (titles.get(windowId) === next) return;
  if (next) titles.set(windowId, next);
  else titles.delete(windowId);
  version += 1;
  for (const listener of listeners) listener();
}

export const getWindowTitle = (windowId: string): string | undefined => titles.get(windowId);

export const getWindowTitlesVersion = (): number => version;

export function subscribeWindowTitles(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
