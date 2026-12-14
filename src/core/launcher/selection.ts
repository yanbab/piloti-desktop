/** Which result is selected, how it completes the field, and the keys of the field. */
import type { LauncherItem, LauncherSection } from "@/core/launcher/items";

/**
 * The selection once the list or the query changed: `null` leaves it as it is.
 * Results that arrive late take it, unless it was moved from the first one.
 */
export function followSelection(state: {
  selected: string;
  first: string;
  previousFirst: string;
  queryChanged: boolean;
  isListed: (value: string) => boolean;
}): string | null {
  const { selected, first, previousFirst, queryChanged, isListed } = state;
  if (!first) return "";
  const untouched = selected === previousFirst;
  return queryChanged || untouched || !selected || !isListed(selected) ? first : null;
}

/** The label the field completes to: the selected result's, if it starts with what is typed. */
export function completionFor(query: string, selected: LauncherItem | undefined): string | undefined {
  if (!query.trim() || !selected) return undefined;
  return selected.label.toLowerCase().startsWith(query.toLowerCase()) ? selected.label : undefined;
}

/** The first `room` results, in their sections. */
export function firstResults(sections: readonly LauncherSection[], room: number): LauncherSection[] {
  let left = room;
  return sections.flatMap((section) => {
    const items = section.items.slice(0, left);
    left -= items.length;
    return items.length > 0 ? [{ ...section, items }] : [];
  });
}

export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  /** Pressed in the search field. */
  inField: boolean;
}

export type LauncherKeyAction =
  | { type: "select-text" }
  /** Puts `query` in the field; `historyIndex` is its place among past searches, or -1. */
  | { type: "query"; query: string; historyIndex: number }
  /** The list has it (arrows, Enter), but not the menu around. */
  | { type: "keep" }
  /** Everyone has it: the menu closes on Escape, the shell has its shortcuts. */
  | { type: "pass" };

/** What a key does. Up on the first result and Down go through past searches, the latest first. */
export function launcherKey(
  press: KeyPress,
  state: { query: string; history: readonly string[]; historyIndex: number; onFirst: boolean },
): LauncherKeyAction {
  const { key, ctrlKey, altKey, metaKey, shiftKey, inField } = press;
  const { query, history, historyIndex, onFirst } = state;

  // Ctrl+A selects the whole query, as on Linux (in a browser on macOS
  // it would move the caret to the start of the line).
  if (ctrlKey && !altKey && !metaKey && !shiftKey && key.toLowerCase() === "a" && inField) {
    return { type: "select-text" };
  }
  if (key === "Escape") return query ? { type: "query", query: "", historyIndex: -1 } : { type: "pass" };
  if ((key === "ArrowLeft" || key === "ArrowRight") && !query) return { type: "pass" };
  if (key === "ArrowUp" && (historyIndex >= 0 || onFirst)) {
    const older = Math.min(history.length - 1, historyIndex + 1);
    if (history.length > 0 && older !== historyIndex) {
      return { type: "query", query: history[older] ?? "", historyIndex: older };
    }
  }
  if (key === "ArrowDown" && historyIndex >= 0) {
    const newer = historyIndex - 1;
    return { type: "query", query: newer < 0 ? "" : (history[newer] ?? ""), historyIndex: newer };
  }
  // Typing stays in the launcher (the menu must not treat letters as
  // typeahead), but global shortcuts (Alt+Space, Alt+N, Shift+Cmd+K…) still
  // reach the shell.
  return altKey || metaKey || ctrlKey ? { type: "pass" } : { type: "keep" };
}
