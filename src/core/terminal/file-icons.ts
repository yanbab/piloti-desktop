/** Nerd Font glyphs for `ls`, by file type (all in the Symbols Nerd Font subset the Terminal loads). */
const BY_EXT: Record<string, string> = {
  js: "\ue74e", mjs: "\ue74e", cjs: "\ue74e", jsx: "\ue7ba", ts: "\ue628", tsx: "\ue7ba",
  json: "\ue60b", html: "\ue736", htm: "\ue736", css: "\ue749", scss: "\ue603",
  md: "\ue73e", py: "\ue73c", rs: "\ue7a8", go: "\ue627", java: "\ue738", c: "\ue61e",
  h: "\ue61e", cpp: "\ue61d", sh: "\uf489", bash: "\uf489", psh: "\uf489",
  txt: "\uf15c", log: "\uf15c", pdf: "\uf1c1", ini: "\ue615", toml: "\ue615", yaml: "\ue615",
  yml: "\ue615", conf: "\ue615", desktop: "\ue615",
  zip: "\uf1c6", tar: "\uf1c6", gz: "\uf1c6", xz: "\uf1c6", bz2: "\uf1c6", zst: "\uf1c6", "7z": "\uf1c6", deb: "\uf1c6",
  png: "\uf1c5", jpg: "\uf1c5", jpeg: "\uf1c5", gif: "\uf1c5", webp: "\uf1c5", svg: "\uf1c5", bmp: "\uf1c5", ico: "\uf1c5",
  mp3: "\uf1c7", ogg: "\uf1c7", flac: "\uf1c7", wav: "\uf1c7", m4a: "\uf1c7", opus: "\uf1c7",
  mp4: "\uf1c8", mkv: "\uf1c8", webm: "\uf1c8", mov: "\uf1c8", avi: "\uf1c8",
};

/** The icon and a space, for one entry. */
export function fileIcon(entry: { name: string; kind: "file" | "directory"; isSymlink?: boolean }): string {
  const git = entry.name.startsWith(".git");
  const glyph = entry.isSymlink
    ? "\uf481"
    : git
      ? "\ue702"
      : entry.kind === "directory"
        ? "\uf07b"
        : (BY_EXT[entry.name.split(".").pop()?.toLowerCase() ?? ""] ?? "\uf15b");
  return `${glyph} `;
}
