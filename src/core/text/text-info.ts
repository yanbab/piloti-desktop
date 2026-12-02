/** What the Editor info pane tells about a document. */
export type LineBreak = "lf" | "crlf" | "cr" | "mixed";

/** The line ending the text uses; LF for a text with none. */
export function detectLineBreak(text: string): LineBreak {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const cr = (text.match(/\r(?!\n)/g) ?? []).length;
  const lf = (text.match(/(?<!\r)\n/g) ?? []).length;
  const kinds = [crlf, cr, lf].filter((n) => n > 0).length;
  if (kinds > 1) return "mixed";
  return crlf > 0 ? "crlf" : cr > 0 ? "cr" : "lf";
}

export interface TextStats {
  lines: number;
  words: number;
  characters: number;
}

export function textStats(text: string): TextStats {
  const trimmed = text.trim();
  return {
    lines: text === "" ? 1 : text.split(/\r\n|\r|\n/).length,
    words: trimmed === "" ? 0 : trimmed.split(/\s+/).length,
    characters: Array.from(text).length,
  };
}

const TYPES: Record<string, string> = {
  md: "Markdown",
  markdown: "Markdown",
  txt: "Plain Text",
  json: "JSON",
  js: "JavaScript",
  mjs: "JavaScript",
  cjs: "JavaScript",
  jsx: "JavaScript (JSX)",
  ts: "TypeScript",
  tsx: "TypeScript (JSX)",
  html: "HTML",
  htm: "HTML",
  xml: "XML",
  svg: "SVG",
  css: "CSS",
  scss: "SCSS",
  ini: "INI",
  conf: "INI",
  cfg: "INI",
  desktop: "Desktop Entry",
  sh: "Shell Script",
  py: "Python",
};

/** A name for the kind of document, by extension (English; callers translate). */
export function documentTypeName(path: string | null): string {
  const name = path?.slice(path.lastIndexOf("/") + 1) ?? "";
  const dot = name.lastIndexOf(".");
  return (dot > 0 ? TYPES[name.slice(dot + 1).toLowerCase()] : undefined) ?? "Plain Text";
}

export const clampWidth = (value: number, fallback: number): number =>
  Number.isFinite(value) ? Math.min(8, Math.max(1, Math.round(value))) : fallback;
