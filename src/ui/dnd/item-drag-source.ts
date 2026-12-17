/**
 * The source side of an item drag, for every view of items (icon grids, the
 * list view): a native drag (`native-items.ts`) whose image is the items as
 * drawn. Wherever it goes in this page it is ours: it tells the Dock and the
 * other views where it is, and the view routes its drop. Elsewhere the page
 * under the pointer takes it, and `dragend` says what was done.
 */
import * as React from "react";
import type { IconGridItem } from "@/core/files/desktop-icons";
import { buildDragImage, flyDragImageBack } from "@/ui/dnd/drag-ghost";
import { broadcastItemDrag, dragPayload, endItemDragBroadcast } from "@/ui/dnd/item-drop";
import { carriesItems, dropEffectOf, ownDrag, writeDraggedItems } from "@/ui/dnd/native-items";

export interface DragPoint {
  x: number;
  y: number;
  copy: boolean;
}

export interface ItemDrag {
  /** The item in hand. */
  primary: IconGridItem;
  /** All that is dragged, the one in hand included. */
  items: readonly IconGridItem[];
  start: { x: number; y: number };
}

export interface ItemDragSourceOptions {
  /** What the drag image shows of an item. */
  nodeOf: (id: string) => HTMLElement | null | undefined;
  /** More CSS for the drag image, which is drawn outside the view. */
  imageStyle?: string;
  /** Once a frame while over this page; null when it leaves it or ends. */
  onMove?: (drag: ItemDrag, point: DragPoint | null) => void;
  /** Dropped in this page. */
  onDrop: (drag: ItemDrag, point: DragPoint) => void;
  /** Another page took the items and moved them. */
  onMovedAway?: (drag: ItemDrag) => void;
}

export function useItemDragSource(options: ItemDragSourceOptions) {
  const optionsRef = React.useRef(options);
  optionsRef.current = options;
  /** What to fade: set once the engine has painted the image, kept while the items fly back. */
  const [drag, setDrag] = React.useState<ItemDrag | null>(null);
  /** The running drag's `release`, for an unmount. */
  const releaseRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => releaseRef.current?.(), []);

  const onDragStart = (primary: IconGridItem, items: readonly IconGridItem[], e: React.DragEvent<HTMLElement>) => {
    const payload = dragPayload(items);
    if (payload.paths.length === 0) {
      e.preventDefault();
      return;
    }
    releaseRef.current?.();
    writeDraggedItems(e.dataTransfer, payload);
    const start = { x: e.clientX, y: e.clientY };
    const current: ItemDrag = { primary, items, start };
    const image = buildDragImage({
      ids: items.map((i) => i.id),
      primaryId: primary.id,
      nodeOf: optionsRef.current.nodeOf,
      pointer: start,
      extra: optionsRef.current.imageStyle,
    });
    // A second copy, to fly back if the drag is given up (the source fades meanwhile).
    const flying = image ? (image.element.cloneNode(true) as HTMLElement) : null;
    if (image) {
      document.body.appendChild(image.element);
      e.dataTransfer.setDragImage(image.element, image.hotspot.x, image.hotspot.y);
      requestAnimationFrame(() => image.element.remove());
    }

    /** Where the pointer last was in this page. */
    let last: DragPoint = { ...start, copy: false };
    let frame = 0;
    let running = true;
    const show = (point: DragPoint | null) => {
      if (point) broadcastItemDrag(primary, items, point.x, point.y);
      else endItemDragBroadcast();
      optionsRef.current.onMove?.(current, point);
    };
    const follow = (ev: DragEvent) => {
      last = { x: ev.clientX, y: ev.clientY, copy: dropEffectOf(ev) === "copy" };
    };
    const onOver = (ev: DragEvent) => {
      if (!carriesItems(ev.dataTransfer)) return;
      ev.preventDefault();
      follow(ev);
      ev.dataTransfer!.dropEffect = dropEffectOf(ev);
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        show(last);
      });
    };
    const onLeave = (ev: DragEvent) => {
      // Left the page (into another window, or the drag ended).
      if (ev.relatedTarget !== null) return;
      cancelAnimationFrame(frame);
      frame = 0;
      show(null);
    };
    const onDrop = (ev: DragEvent) => {
      if (!carriesItems(ev.dataTransfer)) return;
      ev.preventDefault();
      ev.stopPropagation();
      follow(ev);
      release();
      optionsRef.current.onDrop(current, last);
    };
    const onEnd = (ev: DragEvent) => {
      const effect = ev.dataTransfer?.dropEffect ?? "none";
      if (effect === "move") optionsRef.current.onMovedAway?.(current);
      // Given up (Escape, a refused drop): they fly back from where they were let go.
      const back = effect === "none" ? flying : null;
      release(Boolean(back));
      if (back) flyDragImageBack(back, { dx: last.x - start.x, dy: last.y - start.y }, () => unfade());
    };
    const unfade = () => setDrag((shown) => (shown === current ? null : shown));
    /** Ends the drag here; `fading`: the items stay faded while they fly back. */
    const release = (fading = false) => {
      if (!running) return;
      running = false;
      releaseRef.current = null;
      ownDrag.active = false;
      cancelAnimationFrame(frame);
      window.removeEventListener("dragenter", onOver, true);
      window.removeEventListener("dragover", onOver, true);
      window.removeEventListener("dragleave", onLeave, true);
      window.removeEventListener("drop", onDrop, true);
      window.removeEventListener("dragend", onEnd, true);
      window.removeEventListener("pointerdown", onPress, true);
      show(null);
      if (!fading) unfade();
    };
    // The item was removed under the drag, so its `dragend` never came.
    const onPress = () => release();

    releaseRef.current = release;
    ownDrag.active = true;
    window.addEventListener("dragenter", onOver, true);
    window.addEventListener("dragover", onOver, true);
    window.addEventListener("dragleave", onLeave, true);
    window.addEventListener("drop", onDrop, true);
    window.addEventListener("dragend", onEnd, true);
    window.addEventListener("pointerdown", onPress, true);
    // Faded only after the engine painted the image from the items: React
    // would apply it before the event returns, and the image be empty.
    requestAnimationFrame(() => {
      if (running) setDrag(current);
    });
  };

  return { drag, onDragStart };
}
