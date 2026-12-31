/**
 * The desktop fades in from black and out to black, so what shows behind it
 * (the compositor's start colour, the page) is never cut hard.
 */
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";
import { cancelBootLogoForExit, hideBootLogo, showBootLogoForExit } from "@/ui/fx/boot-logo";

const fade = () => fxTransition(FX_DURATION.fade, "fade", "opacity");

/** A desktop whose wallpaper never comes still shows. */
const WALLPAPER_WAIT_MS = 2000;

let markReady = () => {};
const wallpaperReady = new Promise<void>((resolve) => {
  markReady = resolve;
});

/** The wallpaper can be drawn: the desktop may fade in with it. */
export function markWallpaperReady(): void {
  markReady();
}

export function ensureBlackBackdrop(): void {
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
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, WALLPAPER_WAIT_MS));
  void Promise.race([wallpaperReady, timeout]).then(() =>
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        root.style.transition = fade();
        root.style.opacity = "";
        // The boot logo crosses to the desktop.
        hideBootLogo();
      }),
    ),
  );
}

/** Quitting: fade the desktop out to black (and back in when the quit is cancelled). */
export function fadeRoot(visible: boolean): void {
  ensureBlackBackdrop();
  const root = document.getElementById("root");
  if (!root) return;
  root.style.transition = fade();
  root.style.opacity = visible ? "" : "0";
  // The logo is what stays on screen between the desktop and Plymouth's shutdown splash.
  if (visible) cancelBootLogoForExit();
  else showBootLogoForExit();
}
