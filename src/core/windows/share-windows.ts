/**
 * Keeps the previous object of every window that did not change, so that a
 * memoised frame, surface or selector sees the same value. The window list is
 * rebuilt whole on any change (focus, one window's place…).
 */
export function shareWindows<T extends { id: string }>(previous: T[], next: T[]): T[] {
  const byId = new Map(previous.map((w) => [w.id, w]));
  let same = previous.length === next.length;
  const shared = next.map((w, i) => {
    const old = byId.get(w.id);
    const kept = old && sameData(old, w) ? old : w;
    if (kept !== previous[i]) same = false;
    return kept;
  });
  return same ? previous : shared;
}

/** Equal plain data (windows hold only strings, numbers, objects and arrays). */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (k) => k in b && sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  );
}
