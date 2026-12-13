const PC_KEYS: Record<string, string> = { PLUS: "+", Meta: "Super", Left: "←", Right: "→", Up: "↑", Down: "↓" };

export function formatMenuShortcut(shortcut: string, model: "mac" | "pc"): string {
  if (!shortcut) return shortcut;
  if (model === "pc") {
    const pc = shortcut
      .replace(/⌃/g, "Ctrl+")
      .replace(/⌥/g, "Alt+")
      .replace(/⇧/g, "Shift+")
      .replace(/⌘/g, "Super+")
      .replace(/\+\+/g, "+PLUS")
      .replace(/\+$/g, "")
      .split("+")
      .filter(Boolean)
      .map((p) => PC_KEYS[p] ?? p)
      .join("+");
    return pc;
  }
  // Mac style with Apple key symbols (no spaces)
  if (/[⌘⌥⇧⌃]/.test(shortcut)) {
    const match = shortcut.match(/^([⌃⌥⇧⌘]+)\s*(.+)$/);
    return match ? `${match[1]}${match[2]!.replace(/\s+/g, "")}` : shortcut.replace(/\s+/g, "");
  }
  const normalized = shortcut.replace(/\+\+/g, "+PLUS");
  const parts = normalized.split("+").filter(Boolean);
  let hasCtrl = false;
  let hasAlt = false;
  let hasShift = false;
  let hasCmd = false;
  const keys: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "ctrl" || lower === "control") hasCtrl = true;
    else if (lower === "alt" || lower === "option") hasAlt = true;
    else if (lower === "shift") hasShift = true;
    else if (lower === "cmd" || lower === "meta" || lower === "super") hasCmd = true;
    else if (lower === "plus") keys.push("+");
    else if (lower === "left") keys.push("←");
    else if (lower === "right") keys.push("→");
    else if (lower === "up") keys.push("↑");
    else if (lower === "down") keys.push("↓");
    else if (lower === "return" || lower === "enter") keys.push("↩");
    else if (lower === "esc" || lower === "escape") keys.push("⎋");
    else if (lower === "tab") keys.push("⇥");
    else keys.push(part);
  }
  if (hasCtrl && !hasCmd) {
    hasCmd = true;
    hasCtrl = false;
  }
  const mods = [
    hasCtrl ? "⌃" : "",
    hasAlt ? "⌥" : "",
    hasShift ? "⇧" : "",
    hasCmd ? "⌘" : "",
  ].join("");
  return mods ? `${mods}${keys.join("")}` : keys.join("");
}
