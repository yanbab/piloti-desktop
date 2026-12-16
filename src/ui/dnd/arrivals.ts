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
  /** When it was let go (`performance.now()`). */
  since: number;
}

/** Longest the ghost waits for the folder to show the items. */
const WAIT_MS = 3000;

const waiting = new Map<Arrival, ReturnType<typeof setTimeout>>();
const norm = (dir: string) => dir.replace(/\/+$/, "") || "/";

/** Leaves `ghost` where it is until `names` show in `dir` (or a while has passed). */
export function awaitArrival(dir: string, names: readonly string[], at: { x: number; y: number }, ghost: HTMLElement | null): void {
  const arrival: Arrival = { dir: norm(dir), names, at, ghost, since: performance.now() };
  waiting.set(
    arrival,
    setTimeout(() => {
      waiting.delete(arrival);
      fadeAway(arrival.ghost);
    }, WAIT_MS),
  );
}

/** The arrival in `dir` with items there now (some may still be on their way), still waiting. */
export function findArrival(dir: string, has: (name: string) => boolean): Arrival | null {
  const want = norm(dir);
  for (const arrival of waiting.keys()) {
    if (arrival.dir === want && arrival.names.some(has)) return arrival;
  }
  return null;
}

/** Takes `arrival` off the list: its view shows the items now. */
export function takeArrival(arrival: Arrival): void {
  clearTimeout(waiting.get(arrival));
  waiting.delete(arrival);
}

function fadeAway(ghost: HTMLElement | null): void {
  if (!ghost) return;
  ghost.style.transition = "opacity 150ms linear";
  ghost.style.opacity = "0";
  setTimeout(() => ghost.remove(), 170);
}
