/** Edits one key of an INI text without touching the rest of the file. */
export function upsertIniKey(
  existing: string,
  key: string,
  value: string,
  section = "Settings"
): string {
  const lines = existing ? existing.split(/\r?\n/) : [];
  let inSection = false;
  let headerIdx = -1;
  let lastIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      inSection = trimmed.toLowerCase() === `[${section.toLowerCase()}]`;
      if (inSection) {
        headerIdx = i;
        lastIdx = i;
      }
      continue;
    }
    if (!inSection) continue;
    lastIdx = i;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx > 0 && trimmed.slice(0, eqIdx).trim() === key) {
      lines[i] = `${key}=${value}`;
      return `${lines.join("\n").replace(/\n+$/, "")}\n`;
    }
  }

  if (headerIdx === -1) {
    const prefix =
      lines.filter(Boolean).length > 0 ? `${lines.join("\n").replace(/\n+$/, "")}\n\n` : "";
    return `${prefix}[${section}]\n${key}=${value}\n`;
  }

  lines.splice(lastIdx + 1, 0, `${key}=${value}`);
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

/** Applies several keys of one section; returns `existing` itself when nothing changes. */
export function upsertIniKeys(
  existing: string,
  entries: readonly (readonly [string, string])[],
  section: string
): string {
  let text = existing;
  for (const [key, value] of entries) text = upsertIniKey(text, key, value, section);
  // Normalising the file's ending is not a change.
  return text === existing || text === `${existing.replace(/\n+$/, "")}\n` ? existing : text;
}

/** The text between two marker comments is Piloti's; the rest of the file is the user's. */
export function replaceManagedBlock(existing: string, begin: string, end: string, body: string | null): string {
  const start = existing.indexOf(begin);
  const stop = start === -1 ? -1 : existing.indexOf(end, start);
  const block = body === null ? "" : `${begin}\n${body.replace(/\n+$/, "")}\n${end}\n`;
  if (start !== -1 && stop !== -1) {
    // The blank line that separated the block from the user's text goes with it.
    const before = body === null ? existing.slice(0, start).replace(/\n+$/, "\n") : existing.slice(0, start);
    const after = existing.slice(stop + end.length).replace(/^\n/, "");
    return `${before}${block}${after}`;
  }
  if (body === null) return existing;
  const base = existing.replace(/\n+$/, "");
  return base ? `${base}\n\n${block}` : block;
}
