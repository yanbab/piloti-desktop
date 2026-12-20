/**
 * Moves the desktop and the back screen (`core/screens/back-screen.ts`) as two
 * screens stacked one above the other, the menu bar between them. Styles are
 * written directly: a pull runs at frame rate and re-renders nothing.
 *
 * The desktop is offset by a transform on the shell's root element, so the
 * bar, the windows (also the native ones), the Dock and the Overview go down as
 * one, unscaled; the root clips what it holds. The back screen is a fixed
 * layer outside it, as tall as the screen less the bar: fully open, the bar
 * rests at the bottom of the screen.
 */
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";

/** Where the pull stands, for React: what to mount, who has the keyboard. */
export type BackScreenPhase = "closed" | "dragging" | "opening" | "open" | "closing";

/** Layers outside the shell's root that belong to the desktop. */
const FOLLOWERS = "[data-slot='toast-viewport']";

let stage: HTMLElement | null = null;
let screen: HTMLElement | null = null;
let bar: HTMLElement | null = null;
let offset = 0;
let phase: BackScreenPhase = "closed";
let settleTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<(phase: BackScreenPhase) => void>();

const barHeight = () => bar?.offsetHeight ?? 30;
/** The offset at which the back screen is fully shown. */
export const openOffset = (): number => Math.max(0, window.innerHeight - barHeight());
export const currentOffset = (): number => offset;
export const backScreenPhase = (): BackScreenPhase => phase;

export function watchBackScreenPhase(listener: (phase: BackScreenPhase) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function setPhase(next: BackScreenPhase): void {
  if (next === phase) return;
  phase = next;
  for (const listener of [...listeners]) listener(phase);
}

function apply(animate: boolean): void {
  const max = openOffset();
  const transition = animate ? fxTransition(FX_DURATION.slide, "settle", "transform") : "none";
  if (stage) {
    stage.style.transition = transition;
    // No transform at rest: it would make the root the frame of every fixed layer.
    stage.style.transform = offset > 0 || animate ? `translate3d(0, ${offset}px, 0)` : "";
    stage.style.willChange = phase === "closed" || phase === "open" ? "" : "transform";
  }
  // Banners sit in their own layer, above both screens: they go down too.
  for (const follower of document.querySelectorAll<HTMLElement>(FOLLOWERS)) {
    follower.style.transition = transition;
    follower.style.transform = offset > 0 || animate ? `translate3d(0, ${offset}px, 0)` : "";
  }
  const root = document.documentElement;
  root.style.setProperty("--back-screen-progress", String(max > 0 ? Math.min(1, offset / max) : 0));
  const state = phase === "closed" ? (offset > 0 ? "open" : "") : animate ? "animating" : phase === "open" ? "open" : "dragging";
  if (state) root.dataset.backScreen = state;
  else delete root.dataset.backScreen;
  if (screen) {
    screen.style.height = `${max}px`;
    screen.style.transition = transition;
    screen.style.transform = `translate3d(0, ${offset - max}px, 0)`;
    screen.style.visibility = offset > 0 || animate ? "visible" : "hidden";
  }
}

export function registerStage(element: HTMLElement | null): void {
  stage = element;
  apply(false);
}

export function registerScreen(element: HTMLElement | null): void {
  screen = element;
  apply(false);
}

export function registerBar(element: HTMLElement | null): void {
  bar = element;
}

/** Follows the pointer. */
export function dragTo(y: number): void {
  clearTimeout(settleTimer);
  offset = Math.round(Math.min(openOffset(), Math.max(0, y)));
  setPhase("dragging");
  apply(false);
}

/** Slides open or closed; `animate: false` jumps there (the screen locked). */
export function settle(open: boolean, animate = true): void {
  const target = open ? openOffset() : 0;
  clearTimeout(settleTimer);
  const done = open ? "open" : "closed";
  if (!animate || offset === target) {
    offset = target;
    setPhase(done);
    apply(false);
    return;
  }
  offset = target;
  setPhase(open ? "opening" : "closing");
  apply(true);
  settleTimer = setTimeout(() => {
    setPhase(done);
    apply(false);
  }, FX_DURATION.slide + 20);
}

// The screen's height follows the screen's.
if (typeof window !== "undefined") {
  window.addEventListener("resize", () => {
    if (phase === "open") offset = openOffset();
    apply(false);
  });
}
