/**
 * Keys typed between Super and the Launcher's first drawing. Until its field is
 * on screen, the app behind would still get them; a field out of sight takes
 * them instead (a real one, so accents and Backspace work), and the Launcher
 * starts with its text.
 */
let field: HTMLInputElement | null = null;
let before: HTMLElement | null = null;

/** Nobody came for the keys (the Launcher did not open): give the keyboard back. */
const GIVE_UP_MS = 3000;
let timer: ReturnType<typeof setTimeout> | undefined;

export function beginLauncherTypeahead(): void {
  if (field || typeof document === "undefined") return;
  const active = document.activeElement;
  before = active instanceof HTMLElement && active !== document.body ? active : null;
  field = document.createElement("input");
  field.tabIndex = -1;
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.append(field);
  field.focus({ preventScroll: true });
  timer = setTimeout(cancelLauncherTypeahead, GIVE_UP_MS);
}

/** The Launcher closed again before it was drawn: the keyboard goes back. */
export function cancelLauncherTypeahead(): void {
  const back = before;
  const held = field !== null && document.activeElement === field;
  takeLauncherTypeahead();
  if (held && back?.isConnected) back.focus({ preventScroll: true });
}

/** What had the keyboard before, while the keys are being held. */
export const focusBeforeLauncher = (): HTMLElement | null => (field ? before : null);

/** The text typed so far; the field goes away. Call it once the Launcher's field has the focus. */
export function takeLauncherTypeahead(): string {
  clearTimeout(timer);
  const text = field?.value ?? "";
  field?.remove();
  field = null;
  before = null;
  return text;
}
