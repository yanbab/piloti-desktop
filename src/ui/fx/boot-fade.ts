/**
 * The desktop fades in from black and out to black, so what shows behind it
 * (the compositor's start colour, the page) is never cut hard.
 */
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";

const fade = () => fxTransition(FX_DURATION.fade, "fade", "opacity");

function ensureBlackBackdrop(): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.backgroundColor = "#000000";
  if (document.body) document.body.style.backgroundColor = "#000000";
}

/** Before the first render: nothing visible yet. */
export function hideForBoot(root: HTMLElement): void {
  ensureBlackBackdrop();
  root.style.transition = "none";
  root.style.opacity = "0";
}

/** After the first render has been drawn: fade in. */
export function revealAfterFirstFrame(root: HTMLElement): void {
  ensureBlackBackdrop();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      root.style.transition = fade();
      root.style.opacity = "";
    }),
  );
}

/** Quitting: fade the desktop out to black (and back in when the quit is cancelled). */
export function fadeRoot(visible: boolean): void {
  ensureBlackBackdrop();
  const root = document.getElementById("root");
  if (!root) return;
  root.style.transition = fade();
  root.style.opacity = visible ? "" : "0";
}
