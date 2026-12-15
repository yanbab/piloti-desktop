/**
 * Items another window dropped into a folder: the move takes a moment (the
 * file system, then the folder's listing), and the icons must not vanish
 * then pop up elsewhere looking different. The drag's ghost stays where it
 * was released until the folder's view shows the items; that view then
 * starts them from there, selected, and the ghost goes on the same frame.
 */

export interface Arrival {
  dir: string;
  names: readonly string[];
  /** Where the first item's cell was on screen when released (top-left). */
  at: { x: number; y: number };
  ghost: HTMLElement | null;
}

/** Longest the ghost waits for the folder to show the items. */
const WAIT_MS = 3000;

const waiting = new Map<Arrival, ReturnType<typeof setTimeout>>();
const norm = (dir: string) => dir.replace(/\/+$/, "") || "/";

/** Leaves `ghost` where it is until `names` show in `dir` (or a while has passed). */
export function awaitArrival(dir: string, names: readonly string[], at: { x: number; y: number }, ghost: HTMLElement | null): void {
  const arrival: Arrival = { dir: norm(dir), names, at, ghost };
  waiting.set(
    arrival,
    setTimeout(() => {
      waiting.delete(arrival);
      fadeAway(arrival.ghost);
    }, WAIT_MS),
  );
}

/** The arrival in `dir` whose items are all there now, taken off the list. */
export function takeArrival(dir: string, has: (name: string) => boolean): Arrival | null {
  const want = norm(dir);
  for (const [arrival, timer] of waiting) {
    if (arrival.dir !== want || !arrival.names.every(has)) continue;
    clearTimeout(timer);
    waiting.delete(arrival);
    return arrival;
  }
  return null;
}

function fadeAway(ghost: HTMLElement | null): void {
  if (!ghost) return;
  ghost.style.transition = "opacity 150ms linear";
  ghost.style.opacity = "0";
  setTimeout(() => ghost.remove(), 170);
}
