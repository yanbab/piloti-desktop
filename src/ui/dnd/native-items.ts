/**
 * Items dragged out of a window on its own (a module, the demo's frame) are
 * dragged as the engine drags anything: HTML5 drag and drop. Chromium paints
 * the drag image from the item as it is drawn (pixels, emblems, badges,
 * transparency) and moves it across every page of the engine, at compositor
 * speed: the shell, another module window, the same one. Each page under the
 * pointer hears `dragover`, `drop`; the source hears `dragend` with what was
 * done (`dropEffect`).
 *
 * The items travel as `ITEMS_TYPE` (their paths, and the apps' names when
 * they are apps), with the paths as plain text too.
 */
import * as React from "react";
import type { Piloti } from "@/platform/shared/piloti";
import { moveOrCopyFromApp } from "@/ui/dnd/drop-from-app";
import { broadcastItemDrag, endItemDragBroadcast, pathItems, resolveTopDropTarget, routeItemDrop } from "@/ui/dnd/item-drop";

export const ITEMS_TYPE = "application/x-piloti-items";
/**
 * A page sees a drag's data only on `drop`, but its types all along: the
 * items ride in one more type's name too (hex, since names are lowercased),
 * for targets to light as the pointer passes. Not past this length.
 */
const PEEK_PREFIX = "application/x-piloti-peek.";
const MAX_PEEK = 16_000;

const toHex = (text: string) =>
  Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) =>
  new TextDecoder().decode(new Uint8Array((hex.match(/../g) ?? []).map((h) => parseInt(h, 16))));

export interface DraggedItems {
  paths: string[];
  appNames?: string[];
  /** The first item's cell, top-left from the pointer: where it lands from. */
  cell?: { x: number; y: number };
}

/** Puts `items` on a drag's data. */
export function writeDraggedItems(data: DataTransfer, items: DraggedItems): void {
  const json = JSON.stringify(items);
  data.setData(ITEMS_TYPE, json);
  data.setData("text/plain", items.paths.join("\n"));
  const peek = toHex(json);
  if (peek.length <= MAX_PEEK) data.setData(PEEK_PREFIX + peek, "");
  data.effectAllowed = "copyMove";
}

/** Whether a drag carries items (its data is only readable on `drop`). */
export const carriesItems = (data: DataTransfer | null): boolean => Boolean(data?.types.includes(ITEMS_TYPE));

/** The items a drag carries, readable while it passes (none if too many to peek at). */
export function peekDraggedItems(data: DataTransfer | null): DraggedItems | null {
  const type = data?.types.find((t) => t.startsWith(PEEK_PREFIX));
  return type ? parseItems(fromHex(type.slice(PEEK_PREFIX.length))) : null;
}

/** The items a drop carries, or null. */
export function readDraggedItems(data: DataTransfer | null): DraggedItems | null {
  return parseItems(data?.getData(ITEMS_TYPE) ?? "");
}

function parseItems(raw: string): DraggedItems | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<DraggedItems>;
    const paths = Array.isArray(v.paths) ? v.paths.filter((p): p is string => typeof p === "string" && p.startsWith("/")) : [];
    if (paths.length === 0) return null;
    const appNames = Array.isArray(v.appNames) && v.appNames.length === paths.length ? v.appNames.map(String) : undefined;
    const cell = v.cell && Number.isFinite(v.cell.x) && Number.isFinite(v.cell.y) ? { x: v.cell.x, y: v.cell.y } : undefined;
    return { paths, ...(appNames ? { appNames } : null), ...(cell ? { cell } : null) };
  } catch {
    return null;
  }
}

/** Ctrl or Alt held: a copy, as everywhere in the shell. */
export const dropEffectOf = (e: { ctrlKey: boolean; altKey: boolean }): "copy" | "move" =>
  e.ctrlKey || e.altKey ? "copy" : "move";

/**
 * The shell's side: items dragged from a window over the shell light its
 * targets (Desktop folders, the Dock) and drop there. Over a module window
 * the drag belongs to that window's page, which takes it itself.
 */
export function useNativeItemDrop(piloti: Piloti): void {
  React.useEffect(() => {
    let frame = 0;
    let last = { x: 0, y: 0 };
    const onOver = (e: DragEvent) => {
      if (!carriesItems(e.dataTransfer)) return;
      last = { x: e.clientX, y: e.clientY };
      const dragged = peekDraggedItems(e.dataTransfer);
      // Only where something takes them: elsewhere the drag ends as refused,
      // so the window it came from shows the items again at once.
      const target = dragged ? resolveTopDropTarget(e.clientX, e.clientY, dragged.paths) : null;
      if (target && target.kind !== "blocked") {
        e.preventDefault();
        e.dataTransfer!.dropEffect = dropEffectOf(e);
      }
      if (!dragged) return;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const items = pathItems(dragged.paths, dragged.appNames);
        broadcastItemDrag(items[0]!, items, last.x, last.y);
      });
    };
    const onLeave = (e: DragEvent) => {
      // Left the shell's page (into a module window, or the drag ended).
      if (e.relatedTarget === null && carriesItems(e.dataTransfer)) endItemDragBroadcast();
    };
    const onDrop = (e: DragEvent) => {
      // A grid or a folder view took it already.
      if (e.defaultPrevented) return;
      const dragged = readDraggedItems(e.dataTransfer);
      if (!dragged) return;
      e.preventDefault();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      endItemDragBroadcast();
      const point = { x: e.clientX, y: e.clientY, copy: dropEffectOf(e) === "copy" };
      const items = pathItems(dragged.paths, dragged.appNames);
      routeItemDrop(items[0]!, items, point, {
        onDropItems: (list, destPath, options) => {
          const copy = options?.copy === true || Boolean(dragged.appNames);
          void moveOrCopyFromApp(piloti, list, destPath, copy);
        },
      });
    };
    window.addEventListener("dragenter", onOver);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("dragenter", onOver);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [piloti]);
}

/**
 * An app that opens files (Texts, Images): items dragged onto its window open
 * there, the first one, instead of the editor inserting their paths as text.
 * Runs before the page's own handlers, so a text field never sees the drop.
 * In the shell's page (the demo) only drops on the app's own window count:
 * the Desktop and the other windows keep theirs.
 */
export function useOpenDroppedItems(windowId: string, open: (path: string) => void): void {
  const openRef = React.useRef(open);
  openRef.current = open;
  React.useEffect(() => {
    const elsewhere = (e: DragEvent) => {
      const own = windowId ? document.querySelector(`[data-window-id="${CSS.escape(windowId)}"]`) : null;
      return own !== null && !own.contains(e.target as Node | null);
    };
    const onOver = (e: DragEvent) => {
      if (!carriesItems(e.dataTransfer) || elsewhere(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer!.dropEffect = "copy";
    };
    const onDrop = (e: DragEvent) => {
      if (elsewhere(e)) return;
      const dragged = readDraggedItems(e.dataTransfer);
      if (!dragged || dragged.appNames) return;
      e.preventDefault();
      e.stopPropagation();
      openRef.current(dragged.paths[0]!);
    };
    window.addEventListener("dragenter", onOver, true);
    window.addEventListener("dragover", onOver, true);
    window.addEventListener("drop", onDrop, true);
    return () => {
      window.removeEventListener("dragenter", onOver, true);
      window.removeEventListener("dragover", onOver, true);
      window.removeEventListener("drop", onDrop, true);
    };
  }, [windowId]);
}
