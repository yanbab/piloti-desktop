/**
 * Edit menu commands that work in any web view of Domicile: a text field, a
 * CodeMirror editor, a terminal or any editable region. Chromium's
 * `execCommand("paste")` and the async clipboard are often refused in a shell or
 * module page, so on Linux cut, copy and paste are typed as real keys (see
 * `setKeyTyper`). CodeMirror's own history is driven by the app. Menus take the
 * focus, so the field is the one that had it before.
 */

export type EditCommand = "undo" | "redo" | "cut" | "copy" | "paste";

export const EDIT_ACTIONS: Readonly<Record<string, EditCommand>> = {
  "edit:undo": "undo",
  "edit:redo": "redo",
  "edit:cut": "cut",
  "edit:copy": "copy",
  "edit:paste": "paste",
};

const FIELD =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="button"]), textarea, [contenteditable]:not([contenteditable="false"])';
const MENUS = '[data-keeps-edit-target], [role="menu"], [role="menubar"], [data-slot="menubar"], [data-slot="menubar-content"]';

let lastField: HTMLElement | null = null;

/** Types a chord ("ctrl+v") into whatever holds the keyboard. */
let typeChord: ((chord: string) => Promise<void>) | null = null;

/** Set by the native entry points: a typed Ctrl+V is a paste the page can't be refused. */
export function setKeyTyper(typer: (chord: string) => Promise<void>): void {
  typeChord = typer;
}

export const hasKeyTyper = () => typeChord !== null;

const CHORDS = { cut: "ctrl+x", copy: "ctrl+c", paste: "ctrl+v" } as const;
/** A terminal's: plain Ctrl+C belongs to the program, and it cannot cut. */
const TERMINAL_CHORDS = { cut: "ctrl+shift+c", copy: "ctrl+shift+c", paste: "ctrl+shift+v" } as const;

export const isTextField = (element: Element) => element.matches(FIELD);
/** Remembers the last text field that had focus, outside menus and panels that paste into it (call once per page). */
export function trackEditTarget(): () => void {
  const onFocus = (e: FocusEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    // A web view takes typed keys too.
    if (target && !target.closest(MENUS) && target.matches(`${FIELD}, webview`)) lastField = target as HTMLElement;
  };
  document.addEventListener("focusin", onFocus, true);
  return () => document.removeEventListener("focusin", onFocus, true);
}

/** Copies text with the async clipboard, or the legacy way when the page may not use it. */
export async function writeClipboardText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0;pointer-events:none";
    const previous = document.activeElement as HTMLElement | null;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    previous?.focus({ preventScroll: true });
    return ok;
  }
}

export async function readClipboardText(): Promise<string> {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return "";
  }
}

function insertText(field: HTMLElement, text: string) {
  if (!text) return;
  field.focus({ preventScroll: true });
  if (document.execCommand("insertText", false, text)) return;
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    field.setRangeText(text, start, end, "end");
    field.dispatchEvent(new InputEvent("input", { bubbles: true, data: text, inputType: "insertText" }));
  }
}

function selectedText(field: HTMLElement): string {
  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
  }
  return window.getSelection()?.toString() ?? "";
}

/** Runs `command` on the field that had focus, or on the page selection (copy). */
export async function runEditCommand(command: EditCommand): Promise<void> {
  const field = lastField?.isConnected ? lastField : null;
  const selection = window.getSelection()?.toString() ?? "";
  if (!field) {
    if (command === "copy") await writeClipboardText(selection);
    return;
  }
  // Text selected outside the field (a log, a message) is what Copy is for.
  if (command === "copy" && selection && !field.contains(window.getSelection()?.anchorNode ?? null) && !selectedText(field)) {
    await writeClipboardText(selection);
    return;
  }
  field.focus({ preventScroll: true });
  const terminal = field.classList.contains("xterm-helper-textarea");
  if (command === "undo" || command === "redo") {
    if (!terminal) document.execCommand(command);
    return;
  }
  if (typeChord) {
    await typeChord((terminal ? TERMINAL_CHORDS : CHORDS)[command]);
    return;
  }
  // A terminal owns its selection and its input: it answers itself.
  if (terminal) {
    field.dispatchEvent(new CustomEvent("piloti:terminal-edit", { bubbles: true, detail: { command } }));
    return;
  }
  switch (command) {
    case "copy":
      await writeClipboardText(selectedText(field));
      return;
    case "cut": {
      const text = selectedText(field);
      if (!text) return;
      await writeClipboardText(text);
      field.focus({ preventScroll: true });
      document.execCommand("delete");
      return;
    }
    case "paste":
      insertText(field, await readClipboardText());
  }
}

/**
 * Super+C, X and V on a text field or terminal, where keys can be typed. They
 * are typed once Super is up, or it would be part of the chord.
 */
export function installSuperClipboardKeys(): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (!typeChord || e.defaultPrevented || !e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const command = ({ c: "copy", x: "cut", v: "paste" } as const)[e.key.toLowerCase() as "c" | "x" | "v"];
    const target = e.target instanceof Element ? e.target : null;
    if (!command || !target?.matches(FIELD)) return;
    e.preventDefault();
    const release = (up: KeyboardEvent) => {
      if (up.metaKey) return;
      window.removeEventListener("keyup", release, true);
      lastField = target as HTMLElement;
      void runEditCommand(command);
    };
    window.addEventListener("keyup", release, true);
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}

/** Handles `edit:*` actions the shell sends to a module window. */
export function installEditActions(windowId: string): () => void {
  const stopTracking = trackEditTarget();
  const onAction = (e: Event) => {
    const detail = (e as CustomEvent).detail ?? {};
    const command = EDIT_ACTIONS[detail.actionId as string];
    if (command && detail.windowId === windowId) void runEditCommand(command);
  };
  window.addEventListener("piloti:app-action", onAction);
  return () => {
    stopTracking();
    window.removeEventListener("piloti:app-action", onAction);
  };
}
