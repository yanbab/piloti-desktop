/**
 * Find-as-you-type for file views: the keys typed in quick succession build a
 * prefix and the selection jumps to the first name that starts with it. One
 * letter typed again cycles through the names starting with that letter.
 */

export const TYPE_AHEAD_TIMEOUT_MS = 800;

export interface TypeAheadState {
  buffer: string;
  at: number;
}

/** A key that takes part in find-as-you-type (a character, not Space, which opens). */
export function isTypeAheadKey(e: {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): boolean {
  return e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey;
}

/** The typed prefix after `key`, starting over once `timeoutMs` passed since the last one. */
export function appendTypeAhead(
  prev: TypeAheadState | null,
  key: string,
  now: number,
  timeoutMs = TYPE_AHEAD_TIMEOUT_MS,
): TypeAheadState {
  const fresh = !prev || now - prev.at > timeoutMs;
  return { buffer: (fresh ? "" : prev.buffer) + key.toLowerCase(), at: now };
}

/**
 * Index of the name to select for `buffer`, or -1. With a longer prefix the
 * current name is kept while it still matches; with one letter (or the same
 * letter repeated) the search goes on after the current name, and wraps.
 */
export function matchTypeAhead(
  names: readonly string[],
  currentIndex: number,
  buffer: string,
): number {
  if (!buffer || names.length === 0) return -1;
  const cycling = [...buffer].every((c) => c === buffer[0]);
  const needle = cycling ? buffer[0]! : buffer;
  const from = cycling ? currentIndex + 1 : Math.max(currentIndex, 0);
  for (let step = 0; step < names.length; step++) {
    const index = (from + step) % names.length;
    if (names[index]!.toLowerCase().startsWith(needle)) return index;
  }
  return -1;
}

/** The rows a vertical band touches, as inclusive indexes (null when none). */
export function rowsInBand(
  top: number,
  bottom: number,
  firstRowTop: number,
  rowHeight: number,
  rowCount: number,
): { from: number; to: number } | null {
  if (rowCount === 0 || rowHeight <= 0) return null;
  const lo = Math.min(top, bottom);
  const hi = Math.max(top, bottom);
  const from = Math.max(0, Math.floor((lo - firstRowTop) / rowHeight));
  const to = Math.min(rowCount - 1, Math.floor((hi - firstRowTop) / rowHeight));
  return from > to || hi < firstRowTop ? null : { from, to };
}
