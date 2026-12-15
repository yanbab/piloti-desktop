import { MAX_GHOST_PICTURE, type DragGhostLayout } from "@/core/apps/module-channel";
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
  const cell = node!.getBoundingClientRect();
  return {
    cell: { x: cell.left - pointer.x, y: cell.top - pointer.y },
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


const defaultStyles = new Map<string, Map<string, string>>();
let defaultsHostElement: HTMLElement | null = null;
let defaultsHost: ShadowRoot | null = null;
/** What a bare element of this tag computes to, to keep only what differs. */
function defaultStyle(element: Element): Map<string, string> {
  const key = `${element.namespaceURI}|${element.localName}`;
  let styles = defaultStyles.get(key);
  if (styles) return styles;
  // In a shadow root, under `all: initial`: the browser's own styles only, as
  // in the SVG picture, not the page's (Tailwind's reset styles buttons).
  if (!defaultsHost || !defaultsHostElement?.isConnected) {
    defaultsHostElement = document.createElement("div");
    defaultsHostElement.setAttribute("aria-hidden", "true");
    defaultsHostElement.style.cssText = "all:initial;position:fixed;left:-9999px;top:0;visibility:hidden";
    document.body.appendChild(defaultsHostElement);
    defaultsHost = defaultsHostElement.attachShadow({ mode: "open" });
  }
  const bare = document.createElementNS(element.namespaceURI, element.localName);
  const parent = element.namespaceURI === "http://www.w3.org/2000/svg" && element.localName !== "svg"
    ? defaultsHost.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"))
    : defaultsHost;
  parent.appendChild(bare);
  const computed = getComputedStyle(bare);
  styles = new Map();
  for (const name of computed) styles.set(name, computed.getPropertyValue(name));
  parent.removeChild(bare);
  if (parent !== defaultsHost) defaultsHost.removeChild(parent);
  defaultStyles.set(key, styles);
  return styles;
}

const ALWAYS_WRITTEN = /^(border-.*-width|outline-width|column-rule-width)$/;
const CONTENT_SIZES = new Set(["width", "height", "inline-size", "block-size"]);

/** `copy` with the computed style of `source` written inline, element by element. */
function inlineComputed(source: Element, copy: Element): void {
  const computed = getComputedStyle(source);
  const defaults = defaultStyle(source);
  // Text sized by its font: the picture may not have the page's web fonts
  // (the demo's), so it sizes itself again rather than clip.
  const holdsText = (el: Element) =>
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  const fitsText = holdsText(source) || (source.childElementCount === 1 && holdsText(source.firstElementChild!));
  let css = "";
  for (const name of computed) {
    if (fitsText && CONTENT_SIZES.has(name)) continue;
    const value = computed.getPropertyValue(name);
    // A width that computes to 0 only because its style is `none` by default:
    // always written, or `border-style: solid` alone draws 3 px borders.
    if (defaults.get(name) !== value || ALWAYS_WRITTEN.test(name)) css += `${name}:${value};`;
  }
  copy.setAttribute("style", css);
  copy.removeAttribute("class");
  // A picture that is not a data: URL would not load inside the SVG picture.
  if (source instanceof HTMLImageElement && copy instanceof HTMLImageElement && !source.src.startsWith("data:")) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = source.naturalWidth || 1;
      canvas.height = source.naturalHeight || 1;
      canvas.getContext("2d")?.drawImage(source, 0, 0);
      copy.src = canvas.toDataURL("image/png");
    } catch {
      // From another origin: left as it is.
    }
  }
  const from = source.children;
  const to = copy.children;
  for (let i = 0; i < from.length && i < to.length; i++) inlineComputed(from[i]!, to[i]!);
}

/**
 * The drag ghost as drawn, as an SVG picture (`data:` URL): a copy of its
 * elements with their computed styles, so the shell shows exactly what the
 * app showed, emblems, badges and the animation's current frame included.
 * `x`, `y`: its top-left from the ghost's own origin.
 */
export function ghostPicture(
  ghost: HTMLElement,
): { url: string; x: number; y: number; width: number; height: number } | undefined {
  const origin = ghost.getBoundingClientRect();
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const child of ghost.children) {
    const r = child.getBoundingClientRect();
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  if (!(right > left && bottom > top)) return undefined;
  // Room for a shadow or a badge past the edges.
  const pad = 8;
  const width = Math.ceil(right - left) + pad * 2;
  const height = Math.ceil(bottom - top) + pad * 2;
  try {
    const copy = ghost.cloneNode(true) as HTMLElement;
    // Canvases (a Lottie animation drawn on one) don't copy their pixels.
    const canvases = ghost.querySelectorAll("canvas");
    const copies = copy.querySelectorAll("canvas");
    canvases.forEach((canvas, i) => {
      const img = document.createElement("img");
      img.src = canvas.toDataURL("image/png");
      img.className = canvas.className;
      img.setAttribute("style", canvas.getAttribute("style") ?? "");
      copies[i]?.replaceWith(img);
    });
    inlineComputed(ghost, copy);
    // Placed in the picture instead of on the screen: the computed `inset`
    // and its logical forms would put it back where it was.
    for (const name of ["inset", "inset-block", "inset-inline", "inset-block-start", "inset-block-end",
      "inset-inline-start", "inset-inline-end", "right", "bottom", "will-change", "z-index"]) {
      copy.style.removeProperty(name);
    }
    copy.style.position = "absolute";
    copy.style.left = `${origin.left - left + pad}px`;
    copy.style.top = `${origin.top - top + pad}px`;
    copy.style.transform = "none";
    copy.style.opacity = "1";
    copy.style.visibility = "visible";
    copy.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
    const markup = new XMLSerializer().serializeToString(copy);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject x="0" y="0" width="${width}" height="${height}">${markup}</foreignObject></svg>`;
    const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    if (url.length > MAX_GHOST_PICTURE) return undefined;
    return { url, x: left - origin.left - pad, y: top - origin.top - pad, width, height };
  } catch {
    return undefined;
  }
}
