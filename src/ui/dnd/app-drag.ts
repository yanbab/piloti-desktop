/**
 * A drag that started in an app on its own (a module, the demo's iframe),
 * owned by the shell as a compositor owns one (Wayland's `start_drag`, or a
 * window being moved): from the moment the app reports it, a layer over the
 * whole screen takes the pointer, the shell moves the app's picture of it,
 * lights its own targets, and tells the window under the pointer where the
 * drag is (`over`, `leave`) and where it was dropped (`drop`), at every
 * frame. The app the drag came from hears the same, marked `self`: it moves
 * its own icons out of the way and drops in its own grid from them.
 * Domicile gives each pointer move to the surface under the pointer, so the
 * layer is what lets the shell hear them over the app's window too; in the
 * demo, the frame sends its moves on once its drag started (`frameDragHandoff`).
 */
import type { AppDragEvent, DragGhostLayout } from "@/core/apps/module-channel";
import { sendToModule } from "@/platform/shared/module-ipc";
import type { Piloti } from "@/platform/shared/piloti";
import { moveOrCopyFromApp } from "@/ui/dnd/drop-from-app";
import { trackDrag } from "@/ui/dnd/drag-session";
import { broadcastItemDrag, endItemDragBroadcast, pathItems, resolveTopDropTarget, routeItemDrop } from "@/ui/dnd/item-drop";
import { liftGhost } from "@/ui/fx/drag-feedback";
import { awaitArrival } from "@/ui/dnd/arrivals";

/** Longest the ghost waits, after a drop in the app it came from, for the app to draw it. */
const SELF_DROP_WAIT_MS = 500;
/** Longest the drag waits for the window's picture before it asks the app to draw its ghost. */
const PICTURE_WAIT_MS = 300;

interface AppDrag {
  source: string;
  paths: string;
  stop(): void;
  /** The app sent the same drag again, its look drawn (`iconPicture`, `ghostPicture`). */
  setLook(icon: string | undefined, layout: DragGhostLayout | undefined): void;
}

let current: AppDrag | null = null;
/** A ghost left where the app it came from took the drop, until it has drawn the items there. */
const settling = new Map<string, () => void>();

/** Ends the drag `source` reported, if it is the one followed: the app ended it, or drew its drop. */
export function endAppDrag(source: string): void {
  if (current?.source === source) current.stop();
  settling.get(source)?.();
}

/** The module window that would take a drop at a point, and the point in it: one covered there does not count. */
function moduleAt(x: number, y: number, paths: readonly string[]): { instance: string; x: number; y: number } | null {
  const target = resolveTopDropTarget(x, y, paths);
  if (target?.kind !== "module") return null;
  const view = document.querySelector(`[data-module-instance="${CSS.escape(target.instance)}"]`);
  if (!view) return null;
  const r = view.getBoundingClientRect();
  return { instance: target.instance, x: x - r.left, y: y - r.top };
}

/**
 * Follows the drag of `paths` that `source` (its window id) reports, over
 * `frame`, its view. `tell` reaches that app: what the shell did with the
 * drag, and the drag over its own window. `windowPicture` is the window as
 * it is on screen (a PNG `data:` URL, Domicile's `previewWindow`): the
 * ghost is the dragged items cut out of it, pixel for pixel. Without it, or
 * while it does not come, the app is asked for its own drawing (`look`).
 */
export function followAppDrag(
  piloti: Piloti,
  source: string,
  frame: Element,
  drag: { paths: readonly string[]; icon?: string; appNames?: readonly string[]; ghost?: DragGhostLayout; lookOnly?: boolean },
  tell: (event: AppDragEvent) => void,
  windowPicture?: () => Promise<string | null>,
): void {
  const { icon, appNames, ghost: layout } = drag;
  const paths = [...drag.paths];
  if (drag.lookOnly) {
    if (current?.source === source && current.paths === paths.join("\n")) current.setLook(icon, layout);
    return;
  }
  current?.stop();
  if (paths.length === 0) return;
  const items = pathItems(paths, appNames);
  const { ghost, setIcon, setPicture, setPixels } = makeGhost(items[0]!.name, items.length, icon, layout);
  // From now on the pointer is the shell's, wherever it is.
  const layer = document.createElement("div");
  layer.dataset.dragLayer = "";
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483645;cursor:default";
  document.body.appendChild(layer);
  const own = frame.closest("[data-window-id]") ?? frame;
  let shown = false;
  /** The ghost has its look: the window's pixels, or the app was asked for its drawing. */
  let ready = false;
  let movedYet = false;
  let frameId = 0;
  let last = { x: 0, y: 0, copy: false };
  /** The window under the drag that was told so: `source` for the app's own. */
  let under: string | null = null;

  const toModule = (instance: string, event: AppDragEvent) =>
    sendToModule(piloti, { to: instance, type: "drag", ...event });
  /** The app's own window under the point (not something over it), and the point in its view. */
  const selfAt = (x: number, y: number): { x: number; y: number } | null => {
    const top = document.elementsFromPoint(x, y).find((el) => el !== layer);
    if (!top || !(own === top || own.contains(top))) return null;
    const r = frame.getBoundingClientRect();
    return { x: x - r.left, y: y - r.top };
  };
  const leave = () => {
    if (under === source) tell({ state: "leave", self: true });
    else if (under) toModule(under, { state: "leave" });
    under = null;
  };
  const place = () => {
    frameId = 0;
    const self = selfAt(last.x, last.y);
    if (self) {
      if (under !== source) leave();
      under = source;
      endItemDragBroadcast();
      tell({ state: "over", paths, x: self.x, y: self.y, copy: last.copy, self: true });
      return;
    }
    const other = moduleAt(last.x, last.y, paths);
    if (other) {
      if (under !== other.instance) leave();
      under = other.instance;
      // The module lights its own folders; the shell's targets stand down.
      endItemDragBroadcast();
      toModule(other.instance, { state: "over", paths, x: other.x, y: other.y });
      return;
    }
    leave();
    broadcastItemDrag(items[0]!, items, last.x, last.y);
  };
  const onMove = (e: PointerEvent) => {
    // Released where the shell could not see it: nothing to drop.
    if ((e.buttons & 1) === 0) {
      finish();
      return;
    }
    last = { x: e.clientX, y: e.clientY, copy: e.altKey || e.ctrlKey };
    // The ghost follows on this move; what is under it is looked up once a frame.
    ghost.style.transform = `translate3d(${last.x}px, ${last.y}px, 0)`;
    movedYet = true;
    reveal();
    frameId ||= requestAnimationFrame(place);
  };
  const reveal = () => {
    if (shown || !ready || !movedYet || current?.source !== source) return;
    shown = true;
    ghost.style.visibility = "";
    // The app hides the items and its own ghost: from here this one is the drag.
    tell({ state: "outside" });
  };
  const started = performance.now();
  const askLook = (why: string) => {
    if (ready) return;
    console.debug(`[app-drag] no window picture (${why}, ${Math.round(performance.now() - started)} ms): the app draws the ghost`);
    ready = true;
    tell({ state: "look" });
    reveal();
  };
  const onUp = (e: PointerEvent) => {
    const point = { x: e.clientX, y: e.clientY, copy: e.altKey || e.ctrlKey };
    if (shown) ghost.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
    // Never shown (released before its look came): nothing to leave in place.
    stop(shown);
    let kept: HTMLElement | null = shown ? ghost : null;
    // Whether the items leave the app's folder: it then keeps them hidden
    // until they are gone, rather than showing them back for a moment.
    let moved = false;
    const self = selfAt(point.x, point.y);
    const other = self ? null : moduleAt(point.x, point.y, paths);
    if (self) {
      // The app drops in its own grid. Ours stays until it has drawn that
      // (it ends its drag: `endAppDrag`): an overlap does not show, a gap does.
      tell({ state: "drop", paths, x: self.x, y: self.y, copy: point.copy, self: true, ...(appNames ? { appNames: [...appNames] } : null) });
      if (kept) settleThenRemove(source, kept);
      kept = null;
    } else if (other) {
      // Apps are linked to, never moved.
      moved = !appNames && !point.copy;
      toModule(other.instance, {
        state: "drop", paths, x: other.x, y: other.y, copy: point.copy, ...(appNames ? { appNames: [...appNames] } : null),
      });
    } else {
      routeItemDrop(items[0]!, items, point, {
        onDropItems: (list, destPath, options) => {
          moved = !appNames && options?.copy !== true;
          void moveOrCopyFromApp(piloti, list, destPath, moved === false);
          // The ghost stays where it was let go until the folder shows the
          // items, which then start from there (`IconGrid`).
          console.debug(`[app-drag] into ${destPath}: ${!appNames && layout?.cell && kept ? "awaiting the items" : `no arrival (cell ${Boolean(layout?.cell)}, shown ${Boolean(kept)})`}`);
          // Also with no ghost shown (released fast): the items then show once
          // drawn as they will stay, not with a stand-in icon first.
          if (!appNames && layout?.cell) {
            awaitArrival(
              destPath,
              list.map((item) => item.path.slice(item.path.lastIndexOf("/") + 1)),
              { x: point.x + layout.cell.x, y: point.y + layout.cell.y },
              kept,
            );
            kept = null;
          }
        },
      });
    }
    console.debug(`[app-drag] dropped ${self ? "in its app" : other ? "in another app" : "in the shell"}${kept ? ", ghost removed" : ""}`);
    kept?.remove();
    tell({ state: "ended", ...(moved ? { moved } : null) });
  };
  const finish = () => {
    stop();
    tell({ state: "ended" });
  };
  // Escape (grabbed from the compositor while a drag runs) or a lost release.
  const untrack = trackDrag(() => finish(), { pressed: true });
  const stop = (keepGhost = false) => {
    if (current?.source !== source) return;
    current = null;
    untrack();
    if (frameId) cancelAnimationFrame(frameId);
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    if (under && under !== source) toModule(under, { state: "leave" });
    under = null;
    if (!keepGhost) ghost.remove();
    layer.remove();
    endItemDragBroadcast();
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  const cells = layout?.cells;
  const press = layout?.press;
  if (windowPicture && cells && press) {
    const timer = window.setTimeout(() => askLook("too slow"), PICTURE_WAIT_MS);
    void windowPicture()
      .then((url) => (url && current?.source === source ? cutOut(url, frame, cells, press) : null))
      .then(
        (cut) => {
          // Late, while the app's drawing stands in: the real pixels still win.
          if (ready) {
            if (cut && current?.source === source) setPixels(cut);
            return;
          }
          window.clearTimeout(timer);
          if (!cut) return askLook("none");
          setPixels(cut);
          ready = true;
          reveal();
        },
        (error: unknown) => askLook(String(error)),
      );
  } else {
    askLook(!windowPicture ? "no window" : "no cells");
  }
  const setLook = (nextIcon: string | undefined, nextLayout: DragGhostLayout | undefined) => {
    if (nextLayout?.picture) setPicture(nextLayout.picture);
    else if (nextIcon) setIcon(nextIcon);
  };
  current = { source, paths: paths.join("\n"), stop, setLook };
}

/** Removes `ghost` once `source` drew the drop (`endAppDrag`), two frames later, or after a while. */
function settleThenRemove(source: string, ghost: HTMLElement): void {
  settling.get(source)?.();
  let timer = 0;
  const done = () => {
    if (settling.get(source) !== done) return;
    settling.delete(source);
    window.clearTimeout(timer);
    // Its new frame is on screen by then.
    requestAnimationFrame(() => requestAnimationFrame(() => ghost.remove()));
  };
  settling.set(source, done);
  timer = window.setTimeout(done, SELF_DROP_WAIT_MS);
}

/**
 * What the shell shows of the items, as the app's grid did: the first one's
 * icon over its name, with how many there are. With `layout`, in the very
 * place the app drew them around the pointer. Hidden until the drag leaves
 * the app's window.
 */
function makeGhost(
  name: string,
  count: number,
  icon: string | undefined,
  layout: DragGhostLayout | undefined,
): {
  ghost: HTMLElement;
  setIcon: (url: string) => void;
  setPicture: (picture: NonNullable<DragGhostLayout["picture"]>) => void;
  setPixels: (cut: HTMLCanvasElement) => void;
} {
  const iconBox = layout?.icon ?? { x: -32, y: -40, size: 64 };
  const labelBox = layout?.label ?? { x: -56, y: iconBox.y + iconBox.size + 4, width: 112 };
  const ghost = document.createElement("div");
  ghost.dataset.dragGhost = "";
  ghost.style.cssText =
    "position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;visibility:hidden;will-change:transform";
  const body = document.createElement("div");
  body.style.cssText = "position:absolute;left:0;top:0";
  const img = document.createElement("img");
  img.alt = "";
  // max-width: none, or the page's `img { max-width: 100% }` shrinks it to
  // its 0-wide parent.
  img.style.cssText = `position:absolute;left:${iconBox.x}px;top:${iconBox.y}px;width:${iconBox.size}px;height:${iconBox.size}px;max-width:none;object-fit:contain`;
  const setIcon = (url: string) => {
    // Decoded before it is shown: never a blank frame.
    const next = new Image();
    next.src = url;
    void next.decode().then(
      () => {
        img.src = url;
        if (!img.isConnected) body.prepend(img);
      },
      () => undefined,
    );
  };
  if (icon) setIcon(icon);
  // As the grid's selected label (`data-slot="icon-label"`).
  const label = document.createElement("div");
  label.className = "rounded px-1.5 py-0.5 text-center text-ui-body leading-[1.3] font-medium bg-ui-accent text-white";
  label.style.cssText = `position:absolute;left:${labelBox.x}px;top:${labelBox.y}px;width:${labelBox.width}px;overflow-wrap:anywhere`;
  const text = document.createElement("span");
  text.className = "block line-clamp-2 pb-[1px]";
  text.textContent = name;
  label.appendChild(text);
  body.appendChild(label);
  if (count > 1) {
    const badge = document.createElement("span");
    badge.textContent = String(count);
    badge.style.cssText = `position:absolute;left:${iconBox.x + iconBox.size - 14}px;top:${iconBox.y - 6}px;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--ui-accent);color:var(--ui-accent-foreground);font:700 11px/20px system-ui;text-align:center`;
    body.appendChild(badge);
  }
  liftGhost(body);
  ghost.appendChild(body);
  document.body.appendChild(ghost);
  // The app's own drawing of its ghost: shown instead of ours once decoded,
  // so the swap never shows a blank frame.
  let drawn = false;
  const setPicture = (picture: NonNullable<DragGhostLayout["picture"]>) => {
    const next = new Image();
    next.alt = "";
    next.style.cssText = `position:absolute;left:${picture.x}px;top:${picture.y}px;width:${picture.width}px;height:${picture.height}px;max-width:none`;
    next.src = picture.url;
    void next.decode().then(
      () => {
        if (exact) return;
        drawn = true;
        body.replaceChildren(next);
      },
      () => undefined,
    );
  };
  const setIconUnlessDrawn = (url: string) => {
    if (!drawn) setIcon(url);
  };
  /** The items cut out of the window's picture: nothing else replaces them. */
  let exact = false;
  const setPixels = (cut: HTMLCanvasElement) => {
    exact = true;
    drawn = true;
    body.replaceChildren(cut);
  };
  const setPictureUnlessExact = (picture: NonNullable<DragGhostLayout["picture"]>) => {
    if (!exact) setPicture(picture);
  };
  if (layout?.picture) setPicture(layout.picture);
  return { ghost, setIcon: setIconUnlessDrawn, setPicture: setPictureUnlessExact, setPixels };
}

/**
 * The dragged items cut out of their window's picture (`url`, as the
 * compositor last drew it), placed around the pointer as they were around
 * the press: one canvas, at the screen's pixel density.
 */
async function cutOut(
  url: string,
  frame: Element,
  cells: NonNullable<DragGhostLayout["cells"]>,
  press: { x: number; y: number },
): Promise<HTMLCanvasElement | null> {
  const picture = new Image();
  picture.src = url;
  await picture.decode();
  const view = frame.getBoundingClientRect();
  const scale = view.width > 0 ? picture.naturalWidth / view.width : 0;
  if (!(scale > 0)) return null;
  const left = Math.min(...cells.map((c) => c.x));
  const top = Math.min(...cells.map((c) => c.y));
  const width = Math.max(...cells.map((c) => c.x + c.width)) - left;
  const height = Math.max(...cells.map((c) => c.y + c.height)) - top;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  for (const c of cells) {
    const x = Math.round((c.x - left) * scale);
    const y = Math.round((c.y - top) * scale);
    const w = Math.round(c.width * scale);
    const h = Math.round(c.height * scale);
    ctx.drawImage(picture, c.x * scale, c.y * scale, c.width * scale, c.height * scale, x, y, w, h);
    if (w > 2 && h > 2) clearBackground(ctx, x, y, w, h);
  }
  canvas.style.cssText = `position:absolute;left:${left - press.x}px;top:${top - press.y}px;width:${width}px;height:${height}px;max-width:none`;
  return canvas;
}

/**
 * The window's own background taken out of a cell cut from its picture, so
 * the icon floats over what it is dragged across. Only the background seen
 * from the cell's edge goes (a white sheet inside an icon stays); the
 * pixels along it blended into it keep their shape ("colour to alpha").
 * Left as is when the corners share no colour (no plain background there).
 */
export function clearBackground(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const image = ctx.getImageData(x, y, w, h);
  if (clearPlainBackground(image.data, w, h)) ctx.putImageData(image, x, y);
}

/** `clearBackground` on RGBA pixels; false when the corners share no colour. */
export function clearPlainBackground(px: Uint8ClampedArray, w: number, h: number): boolean {
  const at = (p: number) => [px[p * 4]!, px[p * 4 + 1]!, px[p * 4 + 2]!] as const;
  const near = (a: readonly number[], b: readonly number[]) => a.every((v, k) => Math.abs(v - b[k]!) <= 3);
  const corners = [0, w - 1, (h - 1) * w, h * w - 1].map(at);
  // The colour most corners have: one may sit under a neighbour's highlight.
  const bg = corners.find((c) => corners.filter((o) => near(c, o)).length >= 3);
  if (!bg) return false;
  // The background reached from the edge, pixel to neighbouring pixel.
  const gone = new Uint8Array(w * h);
  const queue: number[] = [];
  const visit = (p: number) => {
    if (gone[p] || !near(at(p), bg)) return;
    gone[p] = 1;
    queue.push(p);
  };
  for (let x = 0; x < w; x++) {
    visit(x);
    visit((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    visit(y * w);
    visit(y * w + w - 1);
  }
  while (queue.length > 0) {
    const p = queue.pop()!;
    const x = p % w;
    if (x > 0) visit(p - 1);
    if (x < w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < (h - 1) * w) visit(p + w);
  }
  // Along the background, two pixels deep: the edge's antialiasing, blended
  // into it (one left a light rim).
  const band = new Uint8Array(w * h);
  for (let pass = 1; pass <= 2; pass++) {
    const prev = pass === 1 ? gone : band.map((v) => (v ? 1 : 0)).map((v, p) => v | gone[p]!);
    for (let p = 0; p < w * h; p++) {
      if (gone[p] || band[p]) continue;
      const x = p % w;
      if ((x > 0 && prev[p - 1]) || (x < w - 1 && prev[p + 1]) || (p >= w && prev[p - w]) || (p < (h - 1) * w && prev[p + w])) band[p] = pass;
    }
  }
  for (let p = 0; p < w * h; p++) {
    if (gone[p]) {
      px[p * 4 + 3] = 0;
      continue;
    }
    if (!band[p]) continue;
    let alpha = 0;
    for (let k = 0; k < 3; k++) {
      const v = px[p * 4 + k]!;
      const b = bg[k]!;
      const a = v > b ? (v - b) / (255 - b || 1) : v < b ? (b - v) / (b || 1) : 0;
      if (a > alpha) alpha = a;
    }
    if (alpha <= 0) continue;
    for (let k = 0; k < 3; k++) px[p * 4 + k] = (px[p * 4 + k]! - bg[k]!) / alpha + bg[k]!;
    px[p * 4 + 3] = Math.round(alpha * px[p * 4 + 3]!);
  }
  return true;
}
