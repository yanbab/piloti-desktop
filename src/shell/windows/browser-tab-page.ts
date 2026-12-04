import * as React from "react";

/**
 * What a tab's page gives the tab bar above it, by tab: its theme colour
 * (`<meta name="theme-color">`, painted on its header bar and on the selected
 * tab so the two merge) and its window menu items (Install Web App), shown in
 * the tab bar's window menu. Kept here, not in the window state: they follow
 * the page as it loads.
 */
const colors = new Map<string, string>();
const menus = new Map<string, React.ReactNode>();
const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

export function setBrowserTabColor(tabId: string, color: string | null): void {
  if ((colors.get(tabId) ?? null) === color) return;
  if (color) colors.set(tabId, color);
  else colors.delete(tabId);
  changed();
}

export function setBrowserTabMenu(tabId: string, items: React.ReactNode | null): void {
  if (items == null) {
    if (!menus.delete(tabId)) return;
  } else menus.set(tabId, items);
  changed();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useBrowserTabColor(tabId: string | undefined): string | null {
  return React.useSyncExternalStore(subscribe, () => (tabId ? colors.get(tabId) ?? null : null));
}

export function useBrowserTabMenu(tabId: string | undefined): React.ReactNode {
  return React.useSyncExternalStore(subscribe, () => (tabId ? menus.get(tabId) ?? null : null));
}
