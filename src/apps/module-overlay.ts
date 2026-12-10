/**
 * The module's side of Window Controls Overlay (`core/apps/window-controls-overlay.ts`):
 * `navigator.windowControlsOverlay` and the `--titlebar-area-*` variables for
 * the page, and the regions that drag the window for the shell.
 */
import { oncePerDoubleClick } from "@/core/util/double-click";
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

/** What still takes the press itself: a field the user types in or selects text from. */
const FIELD = 'input, textarea, select, [contenteditable="true"], [role="slider"]';

/**
 * GNOME-style: pressing a button in the titlebar and moving past `threshold`
 * drags the window (a click stays a click). The shell's strips cannot see a
 * press on a control, so the page reports the drag: `drag(true, x, y)` at the
 * start, `drag(false)` at the release. Returns the function that stops it.
 */
export function watchControlDrags(
  drag: (on: boolean, x?: number, y?: number) => void,
  threshold: number
): () => void {
  let press: { x: number; y: number } | null = null;
  let dragging = false;
  const end = () => {
    if (dragging) drag(false);
    press = null;
    dragging = false;
  };
  const onDown = (e: PointerEvent) => {
    end();
    if (e.button !== 0 || !(e.target instanceof Element)) return;
    const control = e.target.closest(CONTROL);
    if (!control || control.matches(FIELD) || !control.closest(DRAG)) return;
    press = { x: e.clientX, y: e.clientY };
  };
  const onMove = (e: PointerEvent) => {
    if (!press || dragging) return;
    if ((e.buttons & 1) === 0) return end();
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) <= threshold) return;
    dragging = true;
    drag(true, e.clientX, e.clientY);
  };
  // The drag ended, so the click that follows the release is not one.
  const onClick = (e: MouseEvent) => {
    if (!suppressClick) return;
    suppressClick = false;
    e.preventDefault();
    e.stopPropagation();
  };
  let suppressClick = false;
  const onUp = () => {
    suppressClick = dragging;
    end();
    if (suppressClick) setTimeout(() => (suppressClick = false), 0);
  };
  window.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onUp, true);
  window.addEventListener("click", onClick, true);
  return () => {
    end();
    window.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onUp, true);
    window.removeEventListener("click", onClick, true);
  };
}

/**
 * A double click on the page's own title bar: the shell sees it only on the
 * strips it lays there, so the page reports the others.
 */
export function watchTitlebarDoubleClick(zoom: () => void): () => void {
  const once = oncePerDoubleClick(zoom);
  const onDouble = (e: MouseEvent) => {
    if (!(e.target instanceof Element) || e.target.closest(FIELD)) return;
    const control = e.target.closest(CONTROL);
    if (control && !control.matches(":disabled")) return;
    if (e.target.closest(DRAG)) once();
  };
  window.addEventListener("dblclick", onDouble);
  return () => window.removeEventListener("dblclick", onDouble);
}
