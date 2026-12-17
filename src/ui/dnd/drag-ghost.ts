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

/**
 * The element a native drag takes its image from: a transparent box over the
 * dragged items (the one in hand first), as big as all of them together. The
 * engine paints it once. `hotspot` is the pointer from its top-left corner, so
 * the image stays where the items were when the drag started.
 */
export function buildDragImage(options: {
  ids: readonly string[];
  primaryId: string;
  nodeOf: (id: string) => HTMLElement | null | undefined;
  pointer: { x: number; y: number };
  extra?: string;
}): { element: HTMLElement; hotspot: { x: number; y: number }; origin: DOMRect } | null {
  const { ids, primaryId, nodeOf, pointer } = options;
  const shown = [primaryId, ...ids.filter((id) => id !== primaryId)].slice(0, MAX_GHOST_ITEMS);
  const rects = shown.flatMap((id) => {
    const node = nodeOf(id);
    return node ? [node.getBoundingClientRect()] : [];
  });
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.left));
  const top = Math.min(...rects.map((r) => r.top));
  const right = Math.max(...rects.map((r) => r.right));
  const bottom = Math.max(...rects.map((r) => r.bottom));
  const origin = new DOMRect(left, top, right - left, bottom - top);
  const element = document.createElement("div");
  element.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${origin.width}px;height:${origin.height}px;transform:translateZ(0);isolation:isolate;pointer-events:none;${options.extra ?? ""}`;
  buildDragGhost(element, { ids, primaryId, nodeOf, origin });
  return { element, hotspot: { x: pointer.x - left, y: pointer.y - top }, origin };
}

/**
 * A cancelled native drag (Escape) vanishes at once: this draws the items
 * flying back from where the pointer left them, as the earlier drags did.
 * Calls `done` when they have landed.
 */
export function flyDragImageBack(element: HTMLElement, by: { dx: number; dy: number }, duration: number, ease: string, done: () => void): void {
  element.style.zIndex = "9999";
  element.style.willChange = "transform";
  element.style.transform = `translate3d(${by.dx}px, ${by.dy}px, 0)`;
  document.body.appendChild(element);
  void element.offsetWidth;
  element.style.transition = `transform ${duration}ms ${ease}`;
  element.style.transform = "translate3d(0, 0, 0)";
  window.setTimeout(() => {
    element.remove();
    done();
  }, duration);
}
