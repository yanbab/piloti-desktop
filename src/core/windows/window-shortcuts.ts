import type { WindowAction } from "@/core/apps/module-channel";

/**
 * The window action of a Ctrl/Cmd chord in a multi-window app: N new window, T
 * new tab, Shift+T reopen the closed tab, W close the tab (the window with its
 * last), Q quit, Shift+Q force quit. A terminal keeps the plain chords for the
 * shell it runs and takes the Shift ones: Shift+N, T, W, Q.
 */
export function windowShortcutAction(key: string, shift: boolean, terminal = false): WindowAction | null {
  const k = key.toLowerCase();
  if (terminal) {
    if (!shift) return null;
    return k === "n" ? "new-window" : k === "t" ? "new-tab" : k === "w" ? "close-tab" : k === "q" ? "quit" : null;
  }
  if (k === "n" && !shift) return "new-window";
  if (k === "t") return shift ? "reopen-tab" : "new-tab";
  if (k === "w" && !shift) return "close-tab";
  if (k === "q") return shift ? "force-quit" : "quit";
  return null;
}

/** The menu shortcuts of the same actions, as labels (`terminal`: see above). */
export function windowShortcutLabel(action: WindowAction, terminal = false): string | undefined {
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
