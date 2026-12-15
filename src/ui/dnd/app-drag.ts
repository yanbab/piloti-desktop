/**
 * A drag that started in an app on its own (a module, the demo's iframe).
 * Domicile gives each pointer move to the surface under the pointer, so once
 * it leaves the app's window the app hears nothing more, not even the release.
 * As a compositor does (Wayland's `start_drag`), the shell then owns the drag:
 * a layer over the whole screen takes the pointer (until then, strips around the
 * app's window: the pointer may go straight into another app's), the shell draws the items
 * and lights its targets, and tells a module window under the pointer where
 * the drag is (`over`, `leave`) and where it was dropped (`drop`), so the
 * module lights and fills its own folders, the source's included.
 * In the demo's iframe the browser keeps the pointer in the frame: the frame
 * sends us the moves once they leave it (`frameDragHandoff`), as Domicile would.
 */
import type { AppDragEvent, DragGhostLayout } from "@/core/apps/module-channel";
import { sendToModule } from "@/platform/shared/module-ipc";
import type { Piloti } from "@/platform/shared/piloti";
import { moveOrCopyFromApp } from "@/ui/dnd/drop-from-app";
import { broadcastItemDrag, endItemDragBroadcast, pathItems, resolveTopDropTarget, routeItemDrop } from "@/ui/dnd/item-drop";
import { liftGhost } from "@/ui/fx/drag-feedback";
import { awaitArrival } from "@/ui/dnd/arrivals";

/** How often a module under the drag hears where it is. */
const MODULE_OVER_MS = 33;

interface AppDrag {
  source: string;
  paths: string;
  stop(): void;
  /** The app sent the same drag again, its look drawn (`iconPicture`, `ghostPicture`). */
  setLook(icon: string | undefined, layout: DragGhostLayout | undefined): void;
}

let current: AppDrag | null = null;

/** Ends the drag `source` reported, if it is the one followed. */
export function endAppDrag(source: string): void {
  if (current?.source === source) current.stop();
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
 * `frame`, its view. `tell` lets the app know what the shell did with it.
 */
export function followAppDrag(
  piloti: Piloti,
  source: string,
  frame: Element,
  drag: { paths: readonly string[]; icon?: string; appNames?: readonly string[]; ghost?: DragGhostLayout; lookOnly?: boolean },
  tell: (event: AppDragEvent) => void,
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
  // Made now, hidden: the pointer may leave the window any moment, and the
  // ghost must be there, its picture decoded, on that very frame.
  const { ghost, setIcon, setPicture } = makeGhost(items[0]!.name, items.length, icon, layout);
  let layer: HTMLElement | null = null;
  const strips = surround(frame);
  let frameId = 0;
  let last = { x: 0, y: 0 };
  let module: { instance: string; sentAt: number } | null = null;

  const toModule = (instance: string, event: AppDragEvent) =>
    sendToModule(piloti, { to: instance, type: "drag", ...event });
  const own = frame.closest("[data-window-id]") ?? frame;
  const overFrame = ({ clientX: x, clientY: y, target }: PointerEvent) => {
    const r = frame.getBoundingClientRect();
    if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return false;
    // Another window, or the Dock, may cover it there.
    return !(target instanceof Element) || target.contains(own) || own.contains(target);
  };
  const place = () => {
    frameId = 0;
    const under = moduleAt(last.x, last.y, paths);
    if (module && module.instance !== under?.instance) {
      toModule(module.instance, { state: "leave" });
      module = null;
    }
    if (under) {
      // The module lights its own folders; the shell's targets stand down.
      endItemDragBroadcast();
      const now = performance.now();
      if (module && now - module.sentAt < MODULE_OVER_MS) return;
      module = { instance: under.instance, sentAt: now };
      toModule(under.instance, { state: "over", paths, x: under.x, y: under.y });
      return;
    }
    broadcastItemDrag(items[0]!, items, last.x, last.y);
  };
  const onMove = (e: PointerEvent) => {
    // Released where the shell could not see it: nothing to drop.
    if ((e.buttons & 1) === 0) {
      finish();
      return;
    }
    // Still in the app's window, before the shell took it: the app draws it.
    if (!layer && overFrame(e)) return;
    if (!layer) {
      layer = document.createElement("div");
      layer.dataset.dragLayer = "";
      layer.style.cssText = "position:fixed;inset:0;z-index:2147483645;cursor:default";
      document.body.appendChild(layer);
      strips.remove();
      ghost.style.visibility = "";
      tell({ state: "outside" });
    }
    last = { x: e.clientX, y: e.clientY };
    // The ghost follows on this move; finding what is under it waits a frame.
    ghost.style.transform = `translate3d(${last.x}px, ${last.y}px, 0)`;
    frameId ||= requestAnimationFrame(place);
  };
  const onUp = (e: PointerEvent) => {
    // Released at once, before any move out of the app's window was heard.
    if (!layer && overFrame(e)) return;
    const point = { x: e.clientX, y: e.clientY, copy: e.altKey || e.ctrlKey };
    // Shown: kept past `stop` for a drop into a folder (`awaitArrival`).
    let keptGhost: HTMLElement | null = layer ? ghost : null;
    if (keptGhost) ghost.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`;
    stop(keptGhost !== null);
    // Whether the items leave the app's folder: it then keeps them hidden
    // until they are gone, rather than showing them back for a moment.
    let moved = false;
    const under = moduleAt(point.x, point.y, paths);
    if (under) {
      // Apps are linked to, never moved.
      moved = !appNames && !point.copy && under.instance !== source;
      toModule(under.instance, {
        state: "drop", paths, x: under.x, y: under.y, copy: point.copy, ...(appNames ? { appNames: [...appNames] } : null),
      });
    } else {
      routeItemDrop(items[0]!, items, point, {
        onDropItems: (list, destPath, options) => {
          moved = !appNames && options?.copy !== true;
          void moveOrCopyFromApp(piloti, list, destPath, moved === false);
          // The ghost stays where it was let go until the folder shows the
          // items, which then start from there (`IconGrid`).
          if (!appNames && layout?.cell && keptGhost) {
            awaitArrival(
              destPath,
              list.map((item) => item.path.slice(item.path.lastIndexOf("/") + 1)),
              { x: point.x + layout.cell.x, y: point.y + layout.cell.y },
              keptGhost,
            );
            keptGhost = null;
          }
        },
      });
    }
    keptGhost?.remove();
    tell({ state: "ended", ...(moved ? { moved } : null) });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") finish();
  };
  const finish = () => {
    stop();
    tell({ state: "ended" });
  };
  const stop = (keepGhost = false) => {
    if (current?.source !== source) return;
    current = null;
    if (frameId) cancelAnimationFrame(frameId);
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("keydown", onKey, true);
    if (module) toModule(module.instance, { state: "leave" });
    if (!keepGhost) ghost.remove();
    layer?.remove();
    strips.remove();
    if (layer) endItemDragBroadcast();
  };
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("keydown", onKey, true);
  const setLook = (nextIcon: string | undefined, nextLayout: DragGhostLayout | undefined) => {
    if (nextLayout?.picture) setPicture(nextLayout.picture);
    else if (nextIcon) setIcon(nextIcon);
  };
  current = { source, paths: paths.join("\n"), stop, setLook };
}

/** Four strips over all of the screen but `frame`: there, the shell hears the pointer. */
function surround(frame: Element): HTMLElement {
  const { left, top, right, bottom } = frame.getBoundingClientRect();
  const group = document.createElement("div");
  group.dataset.dragStrips = "";
  for (const inset of [
    `0 0 calc(100% - ${top}px) 0`,
    `${bottom}px 0 0 0`,
    `${top}px calc(100% - ${left}px) calc(100% - ${bottom}px) 0`,
    `${top}px 0 calc(100% - ${bottom}px) ${right}px`,
  ]) {
    const strip = document.createElement("div");
    strip.style.cssText = `position:fixed;z-index:2147483645;inset:${inset}`;
    group.appendChild(strip);
  }
  document.body.appendChild(group);
  return group;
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
        drawn = true;
        body.replaceChildren(next);
      },
      () => undefined,
    );
  };
  const setIconUnlessDrawn = (url: string) => {
    if (!drawn) setIcon(url);
  };
  if (layout?.picture) setPicture(layout.picture);
  return { ghost, setIcon: setIconUnlessDrawn, setPicture };
}
