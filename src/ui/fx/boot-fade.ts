/**
 * The desktop fades in from transparent and out to transparent, so what shows
 * behind it (the compositor's start colour, the page) is never cut hard. The
 * shell's own colours are painted by the desktop itself, not by the page.
 */
import { FX_DURATION } from "@/ui/fx/motion";

const fade = (root: HTMLElement) => `opacity ${FX_DURATION.fade}ms cubic-bezier(0, 0, 0.2, 1)`;

/** Before the first render: nothing visible yet. */
export function hideForBoot(root: HTMLElement): void {
  root.style.transition = "none";
  root.style.opacity = "0";
}

/** After the first render has been drawn: fade in. */
export function revealAfterFirstFrame(root: HTMLElement): void {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      root.style.transition = fade(root);
      root.style.opacity = "";
    }),
  );
}

/** Quitting: fade the desktop out (and back in when the quit is cancelled). */
export function fadeRoot(visible: boolean): void {
  const root = document.getElementById("root");
  if (!root) return;
  root.style.transition = fade(root);
  root.style.opacity = visible ? "" : "0";
}
