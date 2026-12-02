/** Plain-text find, as Editor' search field does it: case-insensitive, no patterns. */
export interface TextRange {
  from: number;
  to: number;
}

/** Every occurrence of `query` in `text` (up to `limit`); none for an empty query. */
export function findMatches(text: string, query: string, limit = 5000): TextRange[] {
  const needle = query.toLowerCase();
  if (!needle.trim()) return [];
  const hay = text.toLowerCase();
  const found: TextRange[] = [];
  for (let at = hay.indexOf(needle); at !== -1 && found.length < limit; at = hay.indexOf(needle, at + needle.length)) {
    found.push({ from: at, to: at + needle.length });
  }
  return found;
}

/**
 * The match to go to from a selection: the first starting at or after its end
 * (`forward`), or the last ending at or before its start; wrapping around.
 */
export function stepMatch(
  matches: readonly TextRange[],
  selection: TextRange,
  forward: boolean,
): TextRange | undefined {
  if (matches.length === 0) return undefined;
  if (forward) return matches.find((m) => m.from >= selection.to) ?? matches[0];
  return [...matches].reverse().find((m) => m.to <= selection.from) ?? matches.at(-1);
}
