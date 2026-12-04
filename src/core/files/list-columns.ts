/** Folders' list view columns: which are shown, and in what order. */
export type ListColumnId = "name" | "location" | "kind" | "size" | "opened" | "modified" | "created";

/** Columns that can be shown, in the order the menu offers them. */
export const LIST_COLUMN_IDS: readonly ListColumnId[] = [
  "name",
  "location",
  "kind",
  "size",
  "opened",
  "modified",
  "created",
];

export const DEFAULT_LIST_COLUMNS: readonly ListColumnId[] = ["name", "kind", "size", "modified"];

/** Pixel widths; Name takes what is left (`NAME_MIN_PX` at least). */
export const LIST_COLUMN_WIDTH_PX: Record<Exclude<ListColumnId, "name">, number> = {
  location: 180,
  kind: 88,
  size: 88,
  opened: 104,
  modified: 104,
  created: 104,
};
export const NAME_MIN_PX = 160;

/** Which columns go first when the window is too narrow. */
const DROP_ORDER: readonly ListColumnId[] = ["created", "opened", "kind", "modified", "size", "location"];

/** Inserts the Location column right after Name for virtual views (Trash, Recents, Favorites). */
export function withLocationColumn(columns: readonly ListColumnId[]): ListColumnId[] {
  if (columns.includes("location")) return [...columns];
  return ["name", "location", ...columns.filter((c) => c !== "name")];
}

const isColumn = (value: string): value is ListColumnId =>
  (LIST_COLUMN_IDS as readonly string[]).includes(value);

/** "name,kind,size" → columns: unknown and repeated ones dropped, Name always first. */
export function parseListColumns(raw: string | undefined): ListColumnId[] {
  const seen = new Set<ListColumnId>();
  for (const part of (raw ?? "").split(",")) {
    const id = part.trim();
    if (isColumn(id) && id !== "name") seen.add(id);
  }
  return seen.size === 0 && !raw?.trim() ? [...DEFAULT_LIST_COLUMNS] : ["name", ...seen];
}

export const formatListColumns = (columns: readonly ListColumnId[]): string => columns.join(",");

/** `id` moved to `index` (Name stays first; it cannot be moved). */
export function moveListColumn(
  columns: readonly ListColumnId[],
  id: ListColumnId,
  index: number,
): ListColumnId[] {
  if (id === "name" || !columns.includes(id)) return [...columns];
  const rest = columns.filter((c) => c !== id);
  rest.splice(Math.min(Math.max(index, 1), rest.length), 0, id);
  return rest;
}

/** `id` shown or hidden (Name is always shown). A shown column goes last. */
export function toggleListColumn(columns: readonly ListColumnId[], id: ListColumnId): ListColumnId[] {
  if (id === "name") return [...columns];
  return columns.includes(id) ? columns.filter((c) => c !== id) : [...columns, id];
}

/** The columns that fit in `widthPx`, least useful ones dropped first. */
export function fitListColumns(columns: readonly ListColumnId[], widthPx: number): ListColumnId[] {
  const shown = [...columns];
  const total = () =>
    NAME_MIN_PX +
    shown.reduce((sum, id) => sum + (id === "name" ? 0 : LIST_COLUMN_WIDTH_PX[id]), 0);
  for (const id of DROP_ORDER) {
    if (total() <= widthPx) break;
    const at = shown.indexOf(id);
    if (at >= 0) shown.splice(at, 1);
  }
  return shown;
}
