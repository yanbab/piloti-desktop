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

export interface TerminalLinkRange {
  /** 1-based start column in xterm buffer coordinates. */
  startCol: number;
  /** 1-based inclusive end column in xterm buffer coordinates. */
  endCol: number;
  text: string;
  kind: "url" | "path";
}

const URL_PATTERN = /https?:\/\/[^\s<>"'`]+/gi;
const PATH_PATTERN = /(?:^|[\s"'(=:])((?:~\/|\.\.?\/|\/)[A-Za-z0-9._+@~/-]+)/g;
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

function trimTrailing(raw: string): string {
  let out = raw;
  while (
    out.length > 0 &&
    (TRAILING_PUNCT.test(out) || hasExtraCloser(out, "(", ")") || hasExtraCloser(out, "[", "]"))
  ) {
    out = out.slice(0, -1);
  }
  return out;
}

/** Detects `http(s)://` URLs and filesystem paths (`/...`, `~/...`, `./...`, `../...`) on a line. */
export function findLinksInLine(lineText: string): TerminalLinkRange[] {
  const links: TerminalLinkRange[] = [];
  const occupied: Array<{ start: number; end: number }> = [];

  URL_PATTERN.lastIndex = 0;
  for (const match of lineText.matchAll(URL_PATTERN)) {
    const startIdx = match.index ?? 0;
    const url = trimTrailing(match[0]);
    if (!/^https?:\/\/[^/\s]+/i.test(url)) continue;
    const endIdx = startIdx + url.length;
    occupied.push({ start: startIdx, end: endIdx });
    links.push({
      startCol: startIdx + 1,
      endCol: endIdx,
      text: url,
      kind: "url",
    });
  }

  PATH_PATTERN.lastIndex = 0;
  for (const match of lineText.matchAll(PATH_PATTERN)) {
    const full = match[0];
    const captured = match[1] ?? "";
    const startIdx = (match.index ?? 0) + (full.length - captured.length);
    // Strip optional :line(:col) suffix (e.g. src/app.ts:42:10) and trailing punctuation.
    let pathText = trimTrailing(captured).replace(/:\d+(?::\d+)?$/, "");
    if (pathText.length < 2) continue;
    const endIdx = startIdx + pathText.length;
    if (occupied.some((r) => startIdx < r.end && endIdx > r.start)) continue;
    occupied.push({ start: startIdx, end: endIdx });
    links.push({
      startCol: startIdx + 1,
      endCol: endIdx,
      text: pathText,
      kind: "path",
    });
  }

  return links.sort((a, b) => a.startCol - b.startCol);
}

/** Detects `http://` / `https://` URLs on a line and trims trailing punctuation. */
export function findUrlsInLine(lineText: string): LinkRange[] {
  return findLinksInLine(lineText)
    .filter((l) => l.kind === "url")
    .map((l) => ({ startCol: l.startCol, endCol: l.endCol, url: l.text }));
}


export const NERD_FONT = "Piloti Nerd Symbols";

/**
 * Loads the icon symbols (a subset of "Symbols Nerd Font Mono", MIT). The font is
 * inlined as a data URL: an app module is one file, with no assets beside it.
 */
export async function loadNerdFont(): Promise<boolean> {
  if (typeof document === "undefined" || !document.fonts) return false;
  try {
    if (!document.fonts.check(`13px "${NERD_FONT}"`, "\ue5fa") || ![...document.fonts].some((f) => f.family === NERD_FONT)) {
      const { default: url } = await import("@/apps/terminal/fonts/symbols-nerd-font-mono-subset.woff2?inline");
      const face = new FontFace(NERD_FONT, `url(${url})`);
      document.fonts.add(await face.load());
    }
    return true;
  } catch {
    return false;
  }
}

/** The terminal's font stack: the user's font, then the icon symbols (private-use glyphs only). */
export const terminalFontFamily = (family: string) =>
  `${family ? `"${family}", ` : ""}"JetBrains Mono", "DejaVu Sans Mono", "${NERD_FONT}", ui-monospace, monospace`;
