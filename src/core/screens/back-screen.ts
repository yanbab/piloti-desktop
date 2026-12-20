/**
 * The back screen: a second screen above the desktop, as on the Amiga or RISC
 * OS. Pulling the menu bar down slides the whole desktop down, unscaled, and
 * shows it above the bar; the bar is the edge between the two. One at a time,
 * the same on every workspace. A plugin sets it (`ctx.screens`), the shell
 * draws it (`shell/back-screen/`).
 */

/** What the back screen shows. */
export type BackScreenContent = "terminal";

export interface BackScreenSpec {
  /** `<plugin>:<id>`. */
  id: string;
  content: BackScreenContent;
}

export interface BackScreenState {
  screen: BackScreenSpec | null;
  /** Fully pulled down (or on its way there). */
  open: boolean;
}

let state: BackScreenState = { screen: null, open: false };
const listeners = new Set<(state: BackScreenState) => void>();

function set(next: BackScreenState): void {
  if (next.screen === state.screen && next.open === state.open) return;
  state = next;
  for (const listener of [...listeners]) listener(state);
}

export const getBackScreen = (): BackScreenState => state;

export function subscribeBackScreen(listener: (state: BackScreenState) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Sets the back screen; the last one set wins. Returns its removal. */
export function setBackScreen(screen: BackScreenSpec): () => void {
  set({ screen, open: false });
  return () => {
    if (state.screen === screen) set({ screen: null, open: false });
  };
}

/** Opens or closes it (`"toggle"`); nothing without a back screen. */
export function setBackScreenOpen(open: boolean | "toggle"): void {
  if (!state.screen) return;
  set({ ...state, open: open === "toggle" ? !state.open : open });
}
