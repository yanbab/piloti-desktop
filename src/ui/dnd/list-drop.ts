/**
 * Drops into a row or a column of entries (the Dock's pins, tabs): the slot
 * the pointer takes, how it shows (entries parting, or a line), and the list
 * once dropped there. Entries are marked `data-drop-slot="<id>"`.
 */
import { DRAG_DURATION, dragShuffleCss } from "@/ui/fx/drag-feedback";

export type Axis = "x" | "y";

interface Edges {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const DROP_SLOT_ATTR = "data-drop-slot";

const span = (r: Partial<Edges>, axis: Axis): [number, number] =>
  axis === "x" ? [r.left!, r.right!] : [r.top!, r.bottom!];

/** The slot a pointer at `at` (along `axis`) takes among these entries. */
export function insertionIndex(rects: ReadonlyArray<Partial<Edges>>, at: number, axis: Axis = "x"): number {
  let index = 0;
  for (const r of rects) {
    const [start, end] = span(r, axis);
    if (at > (start + end) / 2) index++;
  }
  return index;
}

/** Where slot `index` is along `axis`: between two entries, or at an end. */
export function insertionOffset(
  rects: ReadonlyArray<Partial<Edges>>,
  index: number,
  fallback: number,
  axis: Axis = "x",
): number {
  if (rects.length === 0) return fallback;
  if (index <= 0) return span(rects[0]!, axis)[0] - 1;
  if (index >= rects.length) return span(rects[rects.length - 1]!, axis)[1] + 1;
  return (span(rects[index - 1]!, axis)[1] + span(rects[index]!, axis)[0]) / 2;
}

/**
 * `list` with `ids` put before `before` (the end without one): new ones are
 * added, those already in it move there.
 */
export function placeAt(list: readonly string[], ids: readonly string[], before?: string | null): string[] {
  const placed = [...new Set(ids)];
  const from = before ? list.indexOf(before) : -1;
  // The first entry from `before` on that is not itself being placed.
  const anchor = from < 0 ? undefined : list.slice(from).find((id) => !placed.includes(id));
  const rest = list.filter((id) => !placed.includes(id));
  const at = anchor === undefined ? rest.length : rest.indexOf(anchor);
  return [...rest.slice(0, at), ...placed, ...rest.slice(at)];
}

export interface ListPlacement {
  /** The entry the drop goes before; null: after the last one. */
  before: string | null;
  /** The entries, and the slot taken among them. */
  slots: HTMLElement[];
  index: number;
}

/** Where a drop at `point` goes among the entries of `list`. Null without entries. */
export function listPlacement(list: Element, point: { x: number; y: number }, axis: Axis): ListPlacement | null {
  const slots = Array.from(list.querySelectorAll<HTMLElement>(`[${DROP_SLOT_ATTR}]`));
  if (slots.length === 0) return null;
  const rects = slots.map((slot) => slot.getBoundingClientRect());
  const index = insertionIndex(rects, axis === "x" ? point.x : point.y, axis);
  return { before: slots[index]?.getAttribute(DROP_SLOT_ATTR) ?? null, slots, index };
}

/**
 * The entries part where a drop would go, as icons make way on the desktop.
 * The room is a margin beside one entry: a slot read while it shows is the
 * same one, so the entries don't flicker under a still pointer.
 */
export function createDropGap(axis: Axis) {
  type Side = "marginLeft" | "marginTop" | "marginRight" | "marginBottom";
  let open: { slot: HTMLElement; side: Side } | null = null;
  const move = (slot: HTMLElement, side: Side, value: string, animate: boolean) => {
    slot.style.transition = animate ? dragShuffleCss("margin") : "none";
    slot.style[side] = value;
    // Back to the entry's own transitions, once the move is over (or applied).
    if (animate) window.setTimeout(() => (slot.style.transition = ""), DRAG_DURATION.shuffle);
    else {
      void slot.offsetWidth;
      slot.style.transition = "";
    }
  };
  return {
    show({ slots, index }: ListPlacement) {
      const atEnd = index >= slots.length;
      const slot = slots[atEnd ? slots.length - 1 : index]!;
      const side: Side =
        axis === "x" ? (atEnd ? "marginRight" : "marginLeft") : atEnd ? "marginBottom" : "marginTop";
      if (open?.slot === slot && open.side === side) return;
      if (open) move(open.slot, open.side, "", true);
      const size = axis === "x" ? slot.offsetWidth : slot.offsetHeight;
      const between = slot.parentElement ? parseFloat(getComputedStyle(slot.parentElement).columnGap) || 0 : 0;
      move(slot, side, `${size + between}px`, true);
      open = { slot, side };
    },
    /** `animate` off: something has just taken the room. */
    close(animate = true) {
      if (open) move(open.slot, open.side, "", animate);
      open = null;
    },
  };
}

/** The line and tinted zone drawn over everything while a drag hovers a list (tabs). */
export function createDropIndicator(slot: string) {
  const zone = document.createElement("div");
  zone.dataset.slot = `${slot}-zone`;
  zone.style.cssText =
    "position:fixed;z-index:9999;pointer-events:none;border-radius:8px;" +
    "background:color-mix(in srgb, var(--ui-accent) 14%, transparent);" +
    "box-shadow:inset 0 0 0 1.5px color-mix(in srgb, var(--ui-accent) 55%, transparent);" +
    "opacity:0;transition:opacity 120ms ease";
  const line = document.createElement("div");
  line.dataset.slot = `${slot}-line`;
  line.style.cssText =
    "position:fixed;z-index:9999;pointer-events:none;border-radius:2px;background:var(--ui-accent);" +
    "opacity:0;transition:opacity 120ms ease, left 90ms ease, top 90ms ease";
  document.body.append(zone, line);
  const place = (el: HTMLElement, box: Box | null | undefined) => {
    if (!box) {
      el.style.opacity = "0";
      return;
    }
    Object.assign(el.style, {
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      opacity: "1",
    });
  };
  return {
    show(target: { line: Box; zone: Box } | null) {
      place(zone, target?.zone);
      place(line, target?.line);
    },
    remove() {
      zone.remove();
      line.remove();
    },
  };
}
