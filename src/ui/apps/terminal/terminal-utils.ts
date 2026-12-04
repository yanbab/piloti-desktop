/** Pure helpers for terminal search, clickable URL detection, and font zoom. */

export const TERMINAL_BASE_FONT_SIZE = 13;
export const MIN_TERMINAL_FONT_SIZE = 8;
export const MAX_TERMINAL_FONT_SIZE = 32;

export function clampTerminalFontSize(baseSize: number, delta: number): number {
  const safeBase = Number.isFinite(baseSize) && baseSize > 0 ? baseSize : TERMINAL_BASE_FONT_SIZE;
  return Math.max(MIN_TERMINAL_FONT_SIZE, Math.min(MAX_TERMINAL_FONT_SIZE, Math.round(safeBase + delta)));
}

export interface TerminalSearchMatch {
  /** 0-based buffer row index. */
  row: number;
  /** 0-based column index. */
  col: number;
  length: number;
}

export interface TerminalBufferLineLike {
  translateToString(trimRight?: boolean): string;
}

export interface TerminalBufferLike {
  length: number;
  getLine(y: number): TerminalBufferLineLike | undefined;
}

/** Case-insensitive scan over `buffer` lines for non-empty `query`. */
export function findTerminalMatches(
  buffer: TerminalBufferLike,
  query: string,
  limit = 5000,
): TerminalSearchMatch[] {
  const needle = query.toLowerCase();
  if (!needle.trim()) return [];
  const matches: TerminalSearchMatch[] = [];
  for (let row = 0; row < buffer.length && matches.length < limit; row += 1) {
    const line = buffer.getLine(row)?.translateToString(true);
    if (!line) continue;
    const hay = line.toLowerCase();
    for (
      let at = hay.indexOf(needle);
      at !== -1 && matches.length < limit;
      at = hay.indexOf(needle, at + needle.length)
    ) {
      matches.push({ row, col: at, length: needle.length });
    }
  }
  return matches;
}

/** Steps to the next or previous match with wrap-around; returns -1 when empty. */
export function stepTerminalMatch(
  matches: readonly TerminalSearchMatch[],
  currentIndex: number,
  forward: boolean,
): number {
  if (matches.length === 0) return -1;
  if (currentIndex < 0 || currentIndex >= matches.length) {
    return forward ? 0 : matches.length - 1;
  }
  return forward
    ? (currentIndex + 1) % matches.length
    : (currentIndex - 1 + matches.length) % matches.length;
}

export interface LinkRange {
  /** 1-based start column in xterm buffer coordinates. */
  startCol: number;
  /** 1-based inclusive end column in xterm buffer coordinates. */
  endCol: number;
  url: string;
}

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const TRAILING_PUNCT = /[.,;:!?]$/;

function hasExtraCloser(url: string, open: string, close: string): boolean {
  if (!url.endsWith(close)) return false;
  let balance = 0;
  for (const ch of url) {
    if (ch === open) balance += 1;
    else if (ch === close) balance -= 1;
  }
  return balance < 0;
}

/** Detects `http://` / `https://` URLs on a line and trims trailing punctuation. */
export function findUrlsInLine(lineText: string): LinkRange[] {
  const links: LinkRange[] = [];
  URL_PATTERN.lastIndex = 0;
  for (const match of lineText.matchAll(URL_PATTERN)) {
    const startIdx = match.index ?? 0;
    let url = match[0];
    while (
      url.length > 0 &&
      (TRAILING_PUNCT.test(url) || hasExtraCloser(url, "(", ")") || hasExtraCloser(url, "[", "]"))
    ) {
      url = url.slice(0, -1);
    }
    if (!/^https?:\/\/[^/\s]+/i.test(url)) continue;
    links.push({
      startCol: startIdx + 1,
      endCol: startIdx + url.length,
      url,
    });
  }
  return links;
}

