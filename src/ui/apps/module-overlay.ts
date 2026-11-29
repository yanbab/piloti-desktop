/**
 * The module's side of Window Controls Overlay (`core/apps/window-controls-overlay.ts`):
 * `navigator.windowControlsOverlay` and the `--titlebar-area-*` variables for
 * the page, and the regions that drag the window for the shell.
 */
import {
  dragRegions,
  titlebarAreaRect,
  type OverlayGeometry,
  type Rect,
} from "@/core/apps/window-controls-overlay";

/** What drags the window: titlebars, and what a page marks so. */
const DRAG = '[data-slot="window-titlebar"], [data-window-drag-region], [data-app-region="drag"]';
/** What stays clickable inside them. */
const CONTROL =
  'button, a, input, textarea, select, [role="button"], [role="tab"], [role="slider"], [contenteditable="true"], [data-app-region="no-drag"]';
/**
 * `data-window-no-drag` also marks groups (a header bar's start and end): in
 * the shell they still drag past the threshold, as in GNOME. Here only a marked
 * element without controls inside is cut out, so the space and labels around
 * the buttons drag.
 */
const NO_DRAG = `${CONTROL}, [data-window-no-drag]`;
const isHole = (el: HTMLElement) => el.matches(CONTROL) || !el.querySelector(CONTROL);

/**
 * Installs the stand-in for the standard API; returns `set` to change the
 * geometry (the event fires when the free area changes).
 */
export function installWindowControlsOverlay(initial: OverlayGeometry) {
  let geometry = initial;
  const target = new EventTarget();
  let last = "";
  const overlay = {
    get visible() {
      return geometry.visible;
    },
    getTitlebarAreaRect() {
      const r = titlebarAreaRect(window.innerWidth, geometry);
      return new DOMRect(r.x, r.y, r.width, r.height);
    },
    ongeometrychange: null as ((event: Event) => void) | null,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  try {
    Object.defineProperty(navigator, "windowControlsOverlay", { configurable: true, get: () => overlay });
  } catch {
    // A browser that refuses: the CSS variables still work.
  }
  const apply = () => {
    const r = titlebarAreaRect(window.innerWidth, geometry);
    const style = document.documentElement.style;
    style.setProperty("--titlebar-area-x", `${r.x}px`);
    style.setProperty("--titlebar-area-y", `${r.y}px`);
    style.setProperty("--titlebar-area-width", `${r.width}px`);
    style.setProperty("--titlebar-area-height", `${r.height}px`);
    const key = `${geometry.visible}:${r.x},${r.y},${r.width},${r.height}`;
    if (key === last) return;
    const first = last === "";
    last = key;
    if (first) return;
    const event = Object.assign(new Event("geometrychange"), {
      titlebarAreaRect: new DOMRect(r.x, r.y, r.width, r.height),
      visible: geometry.visible,
    });
    overlay.ongeometrychange?.(event);
    target.dispatchEvent(event);
  };
  window.addEventListener("resize", apply);
  apply();
  return {
    set(next: OverlayGeometry) {
      geometry = next;
      apply();
    },
  };
}

const toRect = (r: DOMRect): Rect => ({ x: r.left, y: r.top, width: r.width, height: r.height });

/**
 * A region taller than this is a column (a sidebar), not a bar. Its controls
 * would cut their whole columns out of its full height, leaving nothing to
 * grab; only its top, where its header sits, drags the window.
 */
const TALL_REGION = 120;
const TALL_REGION_GRAB = 48;
const asBar = (r: Rect): Rect => (r.height > TALL_REGION ? { ...r, height: TALL_REGION_GRAB } : r);

/** The drag regions now, in the page's coordinates. */
export function readDragRegions(root: ParentNode = document): Rect[] {
  const drag = Array.from(root.querySelectorAll<HTMLElement>(DRAG)).filter((el) => !el.parentElement?.closest(DRAG));
  const holes = drag.flatMap((el) =>
    Array.from(el.querySelectorAll<HTMLElement>(NO_DRAG)).filter(
      (h) => isHole(h) && !h.parentElement?.closest(CONTROL) && h.getClientRects().length > 0
    )
  );
  return dragRegions(
    drag.map((el) => asBar(toRect(el.getBoundingClientRect()))),
    holes.map((el) => toRect(el.getBoundingClientRect()))
  );
}

/** Calls `publish` with the drag regions whenever the page's layout changes, at most every 200 ms. */
export function watchDragRegions(publish: (regions: Rect[]) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    timer ??= setTimeout(() => {
      timer = null;
      publish(readDragRegions());
    }, 200);
  };
  const resize = new ResizeObserver(schedule);
  resize.observe(document.documentElement);
  const mutations = new MutationObserver(schedule);
  mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden", "style"] });
  schedule();
  return () => {
    resize.disconnect();
    mutations.disconnect();
    if (timer) clearTimeout(timer);
  };
}
