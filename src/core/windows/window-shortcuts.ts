import type { WindowAction } from "@/core/apps/module-channel";

/** A key press, as a `KeyboardEvent` has it. */
export interface WindowShortcutKey {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}

/**
 * The window action of a chord in a multi-window app. With Ctrl (or Cmd): N
 * new window, T new tab, Shift+T reopen the closed tab, W close the tab (the
 * window with its last), Q quit, Shift+Q force quit; Tab and Page Down the
 * next tab, Shift+Tab and Page Up the previous one. Alt+1 to 8 show a tab by
 * its place and Alt+9 the last one, as in GNOME's apps (Ctrl+digits are
 * Folders' views). A terminal keeps the plain Ctrl chords for the shell it
 * runs and takes the Shift ones: Shift+N, T, W, Q; of the tab chords, Page Up
 * and Page Down. `code` is the physical key, so the digits work on any layout.
 */
export function windowShortcutAction(e: WindowShortcutKey, terminal = false): WindowAction | null {
  const mod = Boolean(e.ctrlKey || e.metaKey);
  const shift = Boolean(e.shiftKey);
  if (e.altKey) {
    if (mod || shift) return null;
    const digit = /^Digit([1-9])$/.exec(e.code ?? "")?.[1] ?? (/^[1-9]$/.test(e.key) ? e.key : null);
    if (!digit) return null;
    return digit === "9" ? "last-tab" : (`tab-${digit}` as WindowAction);
  }
  if (!mod) return null;
  if (!shift && e.key === "PageDown") return "next-tab";
  if (!shift && e.key === "PageUp") return "previous-tab";
  const k = e.key.toLowerCase();
  if (terminal) {
    if (!shift) return null;
    return k === "n" ? "new-window" : k === "t" ? "new-tab" : k === "w" ? "close-tab" : k === "q" ? "quit" : null;
  }
  if (e.key === "Tab") return shift ? "previous-tab" : "next-tab";
  if (k === "n" && !shift) return "new-window";
  if (k === "t") return shift ? "reopen-tab" : "new-tab";
  if (k === "w" && !shift) return "close-tab";
  if (k === "q") return shift ? "force-quit" : "quit";
  return null;
}

/** The menu shortcuts of the same actions, as labels (`terminal`: see above). */
export function windowShortcutLabel(action: WindowAction, terminal = false): string | undefined {
  if (action === "next-tab") return terminal ? "Ctrl+PageDown" : "Ctrl+Tab";
  if (action === "previous-tab") return terminal ? "Ctrl+PageUp" : "Ctrl+Shift+Tab";
  const plain: Partial<Record<WindowAction, string>> = {
    "new-window": "N",
    "new-tab": "T",
    "close-tab": "W",
    quit: "Q",
  };
  if (terminal) return plain[action] ? `Ctrl+Shift+${plain[action]}` : undefined;
  if (action === "reopen-tab") return "Ctrl+Shift+T";
  if (action === "force-quit") return "Ctrl+Shift+Q";
  return plain[action] ? `Ctrl+${plain[action]}` : undefined;
}
