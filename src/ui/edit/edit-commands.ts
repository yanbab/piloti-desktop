/**
 * Edit menu commands that work in any web view of Domicile: a text field, a
 * CodeMirror editor or any editable region. Chromium's `execCommand("paste")`
 * and the async clipboard are often refused in a shell or module page, so
 * every step has a fallback. CodeMirror's own history is driven by the app. Menus take the focus, so the field is the one
 * that had it before.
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
const MENUS = '[role="menu"], [role="menubar"], [data-slot="menubar"], [data-slot="menubar-content"]';

let lastField: HTMLElement | null = null;

/** Remembers the last text field that had focus (call once per page). */
export function trackEditTarget(): () => void {
  const onFocus = (e: FocusEvent) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target && !target.closest(MENUS) && target.matches(FIELD)) lastField = target as HTMLElement;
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
  if (!field) {
    if (command === "copy") await writeClipboardText(window.getSelection()?.toString() ?? "");
    return;
  }
  field.focus({ preventScroll: true });
  // A terminal owns its selection and its input: it answers itself.
  if (field.classList.contains("xterm-helper-textarea")) {
    window.dispatchEvent(new CustomEvent("piloti:terminal-edit", { detail: { command } }));
    return;
  }
  switch (command) {
    case "undo":
      document.execCommand("undo");
      return;
    case "redo":
      document.execCommand("redo");
      return;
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
