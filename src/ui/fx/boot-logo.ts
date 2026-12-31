/**
 * The Piloti logo of the boot splash (Plymouth's `watermark.png`), drawn by the
 * greeter and the shell at the same place and size, so the logo never moves or
 * disappears between Plymouth, the login screen and the desktop's loading.
 * Plain DOM outside React: it stays put while the React tree mounts.
 * Keep the position in step with `WatermarkVerticalAlignment` in
 * `rootfs/usr/share/plymouth/themes/piloti/piloti.plymouth`.
 */
import { FX_DURATION, fxTransition } from "@/ui/fx/motion";

/** Plymouth's watermark.png (104 × 104), inline so it shows before anything loads. */
const WATERMARK_PNG = "data:image/png;base64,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";
const SIZE = 104;
/** Plymouth puts the image at `alignment × (screen − image)`. */
const VERTICAL_ALIGNMENT = 0.96;
const ID = "piloti-boot-logo";

let shownForExit = false;

/** Draw the logo above everything (it ignores the pointer). Safe to call twice. */
export function showBootLogo(fadeIn = false): void {
  if (typeof document === "undefined") return;
  const existing = document.getElementById(ID);
  if (existing) {
    existing.style.transition = fadeIn ? fxTransition(FX_DURATION.fade * 2, "fade", "opacity") : "none";
    existing.style.opacity = "1";
    return;
  }
  const el = document.createElement("img");
  el.id = ID;
  el.src = WATERMARK_PNG;
  el.alt = "";
  el.draggable = false;
  Object.assign(el.style, {
    position: "fixed",
    left: "50%",
    top: `calc((100vh - ${SIZE}px) * ${VERTICAL_ALIGNMENT})`,
    width: `${SIZE}px`,
    height: `${SIZE}px`,
    marginLeft: `-${SIZE / 2}px`,
    zIndex: "2147483647",
    pointerEvents: "none",
    userSelect: "none",
    opacity: fadeIn ? "0" : "1",
  });
  document.documentElement.appendChild(el);
  if (fadeIn) {
    // Next frames: start the fade from 0.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        el.style.transition = fxTransition(FX_DURATION.fade * 2, "fade", "opacity");
        el.style.opacity = "1";
      }),
    );
  }
}

/**
 * Quitting, restarting or powering off: the logo fades in as the desktop fades out,
 * and Plymouth's shutdown splash (same logo, same place) takes over from it.
 */
export function showBootLogoForExit(): void {
  shownForExit = true;
  showBootLogo(true);
}

/** The quit was cancelled: the logo goes again. */
export function cancelBootLogoForExit(): void {
  if (!shownForExit) return;
  shownForExit = false;
  hideBootLogo();
}

/** Fade the logo out (the desktop is ready), then remove it. */
export function hideBootLogo(): void {
  const el = typeof document === "undefined" ? null : document.getElementById(ID);
  if (!el) return;
  el.style.transition = fxTransition(FX_DURATION.fade * 2, "fade", "opacity");
  el.style.opacity = "0";
  window.setTimeout(() => el.remove(), FX_DURATION.fade * 2 + 60);
}
