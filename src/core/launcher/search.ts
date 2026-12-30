/** How the Launcher matches and orders what is typed. */

export function normalizeSearch(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** The words of a typed search, normalized. */
export const searchTokens = (query: string): string[] => normalizeSearch(query).split(/\s+/).filter(Boolean);

/**
 * Scores how well search tokens match a primary title and optional keywords.
 * Returns -1 when any token fails to match.
 */
export function scoreMatch(tokens: readonly string[], primary: string, secondary = ""): number {
  if (tokens.length === 0) return 0;
  const p = normalizeSearch(primary);
  const s = normalizeSearch(secondary);
  const combined = s ? `${p} ${s}` : p;

  let score = 0;
  for (const token of tokens) {
    if (!combined.includes(token)) return -1;
    if (p === token) score += 100;
    else if (p.startsWith(token)) score += 60;
    else if (p.includes(` ${token}`) || p.includes(`-${token}`)) score += 40;
    else if (p.includes(token)) score += 20;
    else score += 5;
  }
  return score;
}

export function filterAndSort<T extends { score: number }>(entries: readonly T[]): T[] {
  return entries.filter((e) => e.score >= 0).sort((a, b) => b.score - a.score);
}

/** Best matches first; equal scores (e.g. an empty search) in A–Z order. */
export function filterAndSortByName<T extends { score: number; label: string }>(entries: readonly T[]): T[] {
  return entries.filter((e) => e.score >= 0).sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

/** `value` first, once, keeping the `max` latest. */
export const rememberLatest = (list: readonly string[], value: string, max: number): string[] =>
  [value, ...list.filter((other) => other !== value)].slice(0, max);
