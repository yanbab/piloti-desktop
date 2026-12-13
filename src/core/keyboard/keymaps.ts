/**
 * `input.keyboard` of the compositor's config (`domicile.json`), as a list of
 * keymaps. The compositor watches the file and applies an edit at once; at
 * startup a keymap xkb cannot compile ends the session, so only write ids the
 * system lists.
 */

/** The user's config, relative to the home folder, and the packaged one. */
export const USER_COMPOSITOR_CONFIG = ".config/piloti/domicile.json";
export const DEFAULT_COMPOSITOR_CONFIG = "/usr/share/piloti-desktop/domicile.json";

export interface KeymapEntry {
  /** What the compositor selects by; unique. Not an xkb id. */
  name: string;
  layout: string;
  /** Empty: the layout's basic variant. */
  variant: string;
  /** Empty: xkb's default model (pc105). */
  model: string;
  /** Kept as found: Piloti does not edit them. */
  options?: string[];
  rules?: string;
}

type Json = Record<string, unknown>;

const XKB_FIELDS = ["xkb_layout", "xkb_variant", "xkb_model", "xkb_options", "xkb_rules"];

const object = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function entry(raw: Json, fallbackName: string): KeymapEntry {
  const options = Array.isArray(raw.xkb_options) ? raw.xkb_options.filter((o) => typeof o === "string") : [];
  const rules = text(raw.xkb_rules);
  // The compositor's default layout is us.
  const layout = text(raw.xkb_layout) || "us";
  const variant = text(raw.xkb_variant);
  return {
    name: text(raw.name) || fallbackName || variant || layout,
    layout,
    variant,
    model: text(raw.xkb_model),
    ...(options.length > 0 ? { options: options as string[] } : {}),
    ...(rules ? { rules } : {}),
  };
}

/** The config's keymaps; throws on text that is not JSON. */
export function readKeymaps(config: string): KeymapEntry[] {
  const keyboard = object(object(object(JSON.parse(config)).input).keyboard);
  const list = Array.isArray(keyboard.keymaps) ? keyboard.keymaps : [];
  // Without `keymaps`, the fields beside it are the one keymap.
  if (list.length === 0) return [entry(keyboard, "")];
  return list.map((raw) => entry(object(raw), ""));
}

/** The config with these keymaps, everything else kept. */
export function writeKeymaps(config: string, keymaps: readonly KeymapEntry[]): string {
  const root = object(JSON.parse(config));
  const input = object(root.input);
  // The xkb_* fields beside `keymaps` must stay unset.
  const keyboard = Object.fromEntries(
    Object.entries(object(input.keyboard)).filter(([key]) => !XKB_FIELDS.includes(key)),
  );
  keyboard.keymaps = keymaps.map((km) => ({
    name: km.name,
    xkb_layout: km.layout,
    ...(km.variant ? { xkb_variant: km.variant } : {}),
    ...(km.model ? { xkb_model: km.model } : {}),
    ...(km.options?.length ? { xkb_options: km.options } : {}),
    ...(km.rules ? { xkb_rules: km.rules } : {}),
  }));
  return JSON.stringify({ ...root, input: { ...input, keyboard } }, null, 2) + "\n";
}

/** A name for a keyboard, not used by `others`: `fr`, `fr-mac`, `fr-mac-2`. */
export function keymapName(layout: string, variant: string, others: readonly KeymapEntry[]): string {
  const base = variant ? `${layout}-${variant}` : layout;
  const taken = new Set(["next", ...others.map((km) => km.name)]);
  let name = base;
  for (let n = 2; taken.has(name); n += 1) name = `${base}-${n}`;
  return name;
}

/**
 * The list with keymap `index` changed. It is renamed when its layout or variant
 * changes, so the name never says another keyboard than the one it types.
 */
export function changeKeymap(
  keymaps: readonly KeymapEntry[],
  index: number,
  change: Partial<Pick<KeymapEntry, "layout" | "variant" | "model">>,
): KeymapEntry[] {
  const before = keymaps[index];
  if (!before) return [...keymaps];
  const after = { ...before, ...change };
  // Another layout has other variants.
  if (after.layout !== before.layout && change.variant === undefined) after.variant = "";
  if (after.layout !== before.layout || after.variant !== before.variant) {
    after.name = keymapName(after.layout, after.variant, keymaps.filter((_, i) => i !== index));
  }
  return keymaps.map((km, i) => (i === index ? after : km));
}
