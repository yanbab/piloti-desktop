/**
 * Drops into a row or a column of entries (the Dock's pins, tabs): the slot
 * the pointer takes, how it shows (entries parting, or a line), and the list
 * once dropped there. Entries are marked `data-drop-slot="<id>"`.
 */
import { DRAG_DURATION, DRAG_EASE_SETTLE } from "@/ui/fx/drag-feedback";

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

const slotsOf = (list: Element, slotAttr = DROP_SLOT_ATTR) =>
  Array.from(list.querySelectorAll<HTMLElement>(`[${slotAttr}]`));

/** The slot `point` takes; `ahead` is how far entry `i` still has to move along `axis`. */
function slotAt(
  slots: readonly HTMLElement[],
  point: { x: number; y: number },
  axis: Axis,
  ahead: (slot: HTMLElement, i: number) => number = () => 0,
): number {
  const rects = slots.map((slot, i) => {
    const r = slot.getBoundingClientRect();
    const by = ahead(slot, i);
    return { left: r.left + by, right: r.right + by, top: r.top + by, bottom: r.bottom + by };
  });
  return insertionIndex(rects, axis === "x" ? point.x : point.y, axis);
}

/**
 * The entry a drop at `point` goes before among those of `list` (null: after
 * the last one). Undefined without entries.
 */
export function dropBefore(
  list: Element,
  point: { x: number; y: number },
  axis: Axis,
  slotAttr = DROP_SLOT_ATTR,
): string | null | undefined {
  const slots = slotsOf(list, slotAttr);
  if (slots.length === 0) return undefined;
  return slots[slotAt(slots, point, axis)]?.getAttribute(slotAttr) ?? null;
}

/**
 * Room for a drop among the entries of a list, as icons make way on the
 * desktop. The list grows by one entry when the room opens and shrinks when it
 * closes; in between only the entries move, so its size stays put. The room is
 * a margin after the last entry, into which those from the slot on slide.
 */
export function createDropGap(axis: Axis, slotAttr = DROP_SLOT_ATTR) {
  const margin = axis === "x" ? "marginRight" : "marginBottom";
  let held: HTMLElement[] = [];
  let index = 0;
  let size = 0;
  // Settling, without overshoot: nothing here bounces.
  const ease = () =>
    ["margin", "translate"].map((p) => `${p} ${DRAG_DURATION.settle}ms ${DRAG_EASE_SETTLE}`).join(", ");
  /** How far a slide has got. */
  const slid = (slot: HTMLElement) =>
    parseFloat(getComputedStyle(slot).translate.split(" ")[axis === "x" ? 0 : 1] ?? "") || 0;
  return {
    /** Opens or moves the room to the slot under `point`; answers as `dropBefore`. */
    place(list: Element, point: { x: number; y: number }): string | null | undefined {
      const slots = slotsOf(list, slotAttr);
      const last = slots[slots.length - 1];
      if (!last) return undefined;
      if (!size) {
        const style = last.parentElement ? getComputedStyle(last.parentElement) : null;
        const between = parseFloat((axis === "x" ? style?.columnGap : style?.rowGap) ?? "") || 0;
        size = (axis === "x" ? last.offsetWidth : last.offsetHeight) + between;
        index = slots.length;
      }
      // By where the entries are heading, not where their slide has got to.
      index = slotAt(slots, point, axis, (slot, i) => (i >= index ? size : 0) - slid(slot));
      held = slots;
      slots.forEach((slot, i) => {
        slot.style.transition = ease();
        slot.style.translate = i < index ? "" : axis === "x" ? `${size}px 0px` : `0px ${size}px`;
        slot.style[margin] = slot === last ? `${size}px` : "";
      });
      return slots[index]?.getAttribute(slotAttr) ?? null;
    },
    /** `animate` off: something has just taken the room. */
    close(animate = true) {
      const slots = held;
      held = [];
      size = 0;
      for (const slot of slots) {
        slot.style.transition = animate ? ease() : "none";
        slot.style.translate = "";
        slot.style[margin] = "";
      }
      // Back to the entries' own transitions, unless the room reopened.
      const restore = () => {
        for (const slot of slots) if (!slot.style.translate && !slot.style[margin]) slot.style.transition = "";
      };
      if (animate) window.setTimeout(restore, DRAG_DURATION.settle);
      else {
        void slots[0]?.offsetWidth;
        restore();
      }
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
