/**
 * Keys typed between an app's launch and its first drawing, as the Launcher's
 * typeahead (`launcher-typeahead.ts`) does for itself: until the module's page
 * is drawn, an offscreen field takes them (a real one, so accents and
 * Backspace work). Once the module says it is ready, the text goes to it
 * (`typeahead` message) and the app decides what to do with it (the Terminal
 * types it into its shell).
 */
export interface TypeaheadField {
  readonly value: string;
  focus(): void;
  remove(): void;
}

export interface TypeaheadEnv {
  createField(): TypeaheadField | null;
  /** What has the keyboard now, to give it back if nobody comes. */
  hasKeyboard(field: TypeaheadField): boolean;
  restoreKeyboard(): void;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
}

/** Nobody came for the keys (the app never drew): give the keyboard back. */
export const TYPEAHEAD_GIVE_UP_MS = 6000;

export function createAppTypeahead(env: TypeaheadEnv) {
  const held = new Map<string, { field: TypeaheadField; timer: unknown }>();
  const done = (instance: string): string => {
    const entry = held.get(instance);
    if (!entry) return "";
    held.delete(instance);
    env.clearTimer(entry.timer);
    const text = entry.field.value;
    entry.field.remove();
    return text;
  };
  return {
    /** Starts holding the keys for an app instance. */
    begin(instance: string): void {
      if (held.has(instance) || held.size > 0) return;
      const field = env.createField();
      if (!field) return;
      field.focus();
      held.set(instance, { field, timer: env.setTimer(() => this.cancel(instance), TYPEAHEAD_GIVE_UP_MS) });
    },
    /** The text typed so far; the field goes away. Call it once the app is drawn. */
    take: done,
    /** The app did not come: the keyboard goes back. */
    cancel(instance: string): void {
      const entry = held.get(instance);
      const had = entry ? env.hasKeyboard(entry.field) : false;
      done(instance);
      if (had) env.restoreKeyboard();
    },
    has: (instance: string) => held.has(instance),
  };
}

function documentEnv(): TypeaheadEnv {
  let before: HTMLElement | null = null;
  return {
    createField() {
      if (typeof document === "undefined") return null;
      const active = document.activeElement;
      // Someone is typing in a field already: leave the keyboard to it.
      if (active instanceof HTMLElement && active.matches("input, textarea, [contenteditable]")) return null;
      before = active instanceof HTMLElement && active !== document.body ? active : null;
      const input = document.createElement("input");
      input.tabIndex = -1;
      input.setAttribute("aria-hidden", "true");
      input.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.append(input);
      return {
        get value() {
          return input.value;
        },
        focus: () => input.focus({ preventScroll: true }),
        remove: () => input.remove(),
        input,
      } as TypeaheadField;
    },
    hasKeyboard: (field) => document.activeElement === (field as unknown as { input: HTMLElement }).input,
    restoreKeyboard() {
      if (before?.isConnected) before.focus({ preventScroll: true });
    },
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
  };
}

let shared: ReturnType<typeof createAppTypeahead> | null = null;
const typeahead = () => (shared ??= createAppTypeahead(documentEnv()));

export const beginAppTypeahead = (instance: string): void => typeahead().begin(instance);
export const takeAppTypeahead = (instance: string): string => typeahead().take(instance);
export const cancelAppTypeahead = (instance: string): void => typeahead().cancel(instance);
