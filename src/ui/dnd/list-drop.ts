/**
 * Drops into a row or a column of entries (the Dock's pins, tabs): the slot
 * the pointer takes, the line that marks it, and the list once dropped there.
 * Entries are marked `data-drop-slot="<id>"`.
 */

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
  /** The insertion line, in viewport coordinates. */
  line: Box;
}

/** Where a drop at `point` goes among the entries of `list`. Null without entries. */
export function listPlacement(list: Element, point: { x: number; y: number }, axis: Axis): ListPlacement | null {
  const slots = Array.from(list.querySelectorAll(`[${DROP_SLOT_ATTR}]`));
  if (slots.length === 0) return null;
  const rects = slots.map((slot) => slot.getBoundingClientRect());
  const index = insertionIndex(rects, axis === "x" ? point.x : point.y, axis);
  const offset = Math.round(insertionOffset(rects, index, 0, axis) - 1.5);
  const beside = rects[Math.min(index, rects.length - 1)]!;
  return {
    before: slots[index]?.getAttribute(DROP_SLOT_ATTR) ?? null,
    line:
      axis === "x"
        ? { left: offset, top: beside.top, width: 3, height: beside.height }
        : { left: beside.left, top: offset, width: beside.width, height: 3 },
  };
}

/** The line (and an optional tinted zone) drawn over everything while a drag hovers a list. */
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
  // Over the dragged icon too, which sits right on the line.
  line.style.cssText =
    "position:fixed;z-index:2147483647;pointer-events:none;border-radius:2px;background:var(--ui-accent);" +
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
    show(target: { line: Box; zone?: Box } | null) {
      place(zone, target?.zone);
      place(line, target?.line);
    },
    remove() {
      zone.remove();
      line.remove();
    },
  };
}
