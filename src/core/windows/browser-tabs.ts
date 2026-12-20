/** What moving, detaching and closing a Browser tab changes. */
import { mruRaise } from "@/core/windows/mru";
import type { WindowPlacement } from "@/core/windows/types";
import { clampWindowBounds } from "@/core/windows/window-bounds";

/** How many closed tabs "Reopen Closed Tab" can bring back. */
const MAX_CLOSED_TABS = 20;

/** The saved list of closed pages, whatever the file holds. */
export const closedTabsFrom = (saved: unknown): string[] =>
  Array.isArray(saved) ? saved.filter((url): url is string => typeof url === "string") : [];

/** The list with `url` as the latest closed page. */
export const rememberClosedTab = (urls: readonly string[], url: string): string[] =>
  [...urls, url].slice(-MAX_CLOSED_TABS);

/** The latest closed page and what is left, or `null` when there is none. */
export function takeClosedTab(urls: readonly string[]): { url: string; rest: string[] } | null {
  const url = urls.at(-1);
  return url ? { url, rest: urls.slice(0, -1) } : null;
}

/**
 * The tab to show after `step` (`next`, `previous`, a place from 0, or -1 for
 * the last), from `ids` in bar order and the active one; `null` to stay.
 */
export function tabToShow(
  ids: readonly string[],
  activeId: string | undefined,
  step: "next" | "previous" | number,
): string | null {
  if (ids.length < 2) return null;
  const at = activeId ? ids.indexOf(activeId) : -1;
  const next =
    step === "next"
      ? (at + 1) % ids.length
      : step === "previous"
        ? (at - 1 + ids.length) % ids.length
        : step < 0
          ? ids.length - 1
          : step;
  const target = ids[next];
  return target && target !== activeId ? target : null;
}

/**
 * The other windows of `into`'s app whose tabs Window ▸ Merge All Windows
 * brings into it: tabbed ones (Browser, app modules), on its workspace.
 */
export function mergeableWindows<
  T extends { id: string; appId: string; workspace: number; pinned?: boolean; minimized?: boolean },
>(windows: readonly T[], into: T): T[] {
  if (!into.id.startsWith("browser:")) return [];
  return windows.filter(
    (w) =>
      w.id !== into.id &&
      w.id.startsWith("browser:") &&
      w.appId === into.appId &&
      (w.workspace === into.workspace || w.pinned || into.pinned),
  );
}

/**
 * The window a detached tab gets: its source's size, where it was dropped (or
 * a step down and right of the source), on screen, as a normal window.
 */
export function detachedTabPlacement<T extends WindowPlacement>(
  source: T,
  at: { x: number; y: number } | undefined,
  screen: { width: number; height: number },
  zIndex: number,
): T {
  const clamped = clampWindowBounds(
    at ?? { x: source.position.x + 36, y: source.position.y + 36 },
    source.size,
    screen.width,
    screen.height,
    { minWidth: 420, minHeight: 300 },
  );
  return {
    ...source,
    position: clamped.position,
    size: clamped.size,
    minimized: false,
    maximized: false,
    fullscreen: false,
    tiled: null,
    zIndex,
  };
}

/** After a tab moved between windows: the target comes up, an emptied source goes. */
export function placementsAfterTabMove<T extends WindowPlacement>(
  placements: Readonly<Record<string, T>>,
  move: { from: string; to: string; fromEmptied: boolean },
  zIndex: number,
): Record<string, T> {
  const next = { ...placements };
  if (move.fromEmptied) delete next[move.from];
  const target = placements[move.to];
  if (target) next[move.to] = { ...target, minimized: false, zIndex };
  return next;
}

/** The window order after that move, by window id. */
export const mruAfterTabMove = (
  mru: readonly string[],
  move: { fromWindowId: string; toWindowId: string; fromEmptied: boolean },
): string[] =>
  mruRaise(move.fromEmptied ? mru.filter((id) => id !== move.fromWindowId) : mru, move.toWindowId);
