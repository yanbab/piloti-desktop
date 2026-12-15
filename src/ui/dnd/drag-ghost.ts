import type { DragGhostLayout } from "@/core/apps/module-channel";
import { liftGhost } from "@/ui/fx/drag-feedback";

/** Ghosts show a handful of items; the badge says how many there are. */
const MAX_GHOST_ITEMS = 8;

/**
 * Fills a `DragOverlay` with lifted clones of the dragged items' elements,
 * kept where they are relative to `origin` (the element in hand), so what you
 * drag is what you see. Items that aren't rendered are only counted.
 */
export function buildDragGhost(
  host: HTMLElement,
  options: {
    ids: readonly string[];
    primaryId: string;
    nodeOf: (id: string) => HTMLElement | null | undefined;
    origin: DOMRect;
  },
): void {
  const { ids, primaryId, nodeOf, origin } = options;
  if (host.childElementCount > 0) return;
  const ordered = [primaryId, ...ids.filter((id) => id !== primaryId)];
  for (const id of ordered.slice(0, MAX_GHOST_ITEMS)) {
    const node = nodeOf(id);
    if (!node) continue;
    const rect = node.getBoundingClientRect();
    const clone = node.cloneNode(true) as HTMLElement;
    clone.removeAttribute("id");
    clone.removeAttribute("data-vfs-drop-path");
    clone.removeAttribute("role");
    clone.tabIndex = -1;
    clone.style.cssText = [
      "position:absolute",
      `left:${rect.left - origin.left}px`,
      `top:${rect.top - origin.top}px`,
      `width:${rect.width}px`,
      `height:${rect.height}px`,
      "margin:0",
    ].join(";");
    liftGhost(clone);
    host.appendChild(clone);
    if (id === primaryId && ids.length > 1) {
      const badge = document.createElement("span");
      badge.textContent = String(ids.length);
      badge.style.cssText =
        "position:absolute;top:2px;right:6px;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--ui-accent);color:var(--ui-accent-foreground);font:700 11px/20px system-ui;text-align:center";
      clone.appendChild(badge);
    }
  }
}

/** Longest icon an app sends the shell with a drag (it travels as a command's word). */
const MAX_ICON_URL = 40_000;

/**
 * The icon of a grid item's element as a `data:` URL, for the shell to draw a
 * drag that left the app's window; `undefined` when there is none or it is too big.
 */
export function iconSnapshot(node: HTMLElement | null | undefined): string | undefined {
  const icon = node?.querySelector("img, svg, canvas");
  if (!icon) return undefined;
  let url: string | undefined;
  try {
    if (icon instanceof SVGSVGElement) {
      const box = icon.getBoundingClientRect();
      const clone = icon.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(Math.round(box.width)));
      clone.setAttribute("height", String(Math.round(box.height)));
      const text = new XMLSerializer().serializeToString(clone);
      url = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(text)))}`;
    } else if (icon instanceof HTMLImageElement && icon.src.startsWith("data:") && icon.src.length <= MAX_ICON_URL) {
      url = icon.src;
    } else if (icon instanceof HTMLImageElement || icon instanceof HTMLCanvasElement) {
      // A thumbnail is too big as it is: drawn again at the size shown.
      const [w, h] = icon instanceof HTMLImageElement ? [icon.naturalWidth, icon.naturalHeight] : [icon.width, icon.height];
      const scale = 64 / Math.max(w, h, 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      canvas.getContext("2d")?.drawImage(icon, 0, 0, canvas.width, canvas.height);
      url = canvas.toDataURL("image/png");
    }
  } catch {
    return undefined;
  }
  return url && url.length <= MAX_ICON_URL ? url : undefined;
}

/**
 * Where an item's icon and label sit around the pointer, for the shell to draw
 * the same ghost once the pointer leaves the window.
 */
export function ghostLayout(
  node: HTMLElement | null | undefined,
  pointer: { x: number; y: number },
): DragGhostLayout | undefined {
  const icon = node?.querySelector("img, svg, canvas")?.getBoundingClientRect();
  if (!icon || icon.width === 0) return undefined;
  const label = node?.querySelector('[data-slot="icon-label"]')?.getBoundingClientRect();
  return {
    icon: { x: icon.left - pointer.x, y: icon.top - pointer.y, size: Math.max(icon.width, icon.height) },
    ...(label && label.width > 0
      ? { label: { x: label.left - pointer.x, y: label.top - pointer.y, width: label.width } }
      : null),
  };
}

/**
 * The item's icon drawn into a small PNG `data:` URL, whatever it is (an SVG,
 * a Lottie animation, a theme's picture from another origin): what
 * `iconSnapshot` can't send. Asynchronous: an SVG must load as a picture first.
 */
export async function iconPicture(node: HTMLElement | null | undefined): Promise<string | undefined> {
  const icon = node?.querySelector("img, svg, canvas");
  if (!icon) return undefined;
  const box = icon.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return undefined;
  try {
    let source: CanvasImageSource;
    if (icon instanceof SVGSVGElement) {
      const clone = icon.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(box.width));
      clone.setAttribute("height", String(box.height));
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
      await img.decode();
      source = img;
    } else if (icon instanceof HTMLImageElement) {
      await icon.decode();
      source = icon;
    } else {
      source = icon as HTMLCanvasElement;
    }
    for (const scale of [Math.min(2, globalThis.devicePixelRatio || 1), 1]) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(box.width * scale));
      canvas.height = Math.max(1, Math.round(box.height * scale));
      canvas.getContext("2d")?.drawImage(source, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/png");
      if (url.length <= MAX_ICON_URL) return url;
    }
  } catch {
    // A picture from another origin (the canvas refuses it), or one that failed to load.
  }
  return undefined;
}
