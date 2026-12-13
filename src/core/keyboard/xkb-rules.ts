/**
 * The keyboards the system knows: xkeyboard-config's rules list, read from the
 * machine (never copied by hand). See `parseXkbRules` for the format.
 */

export const XKB_RULES_PATH = "/usr/share/X11/xkb/rules/evdev.lst";

export interface XkbChoice {
  id: string;
  description: string;
}

export interface XkbRules {
  models: XkbChoice[];
  layouts: XkbChoice[];
  /** Variants by layout id; a layout without any has no entry. */
  variants: Record<string, XkbChoice[]>;
}

/** Listed by xkeyboard-config, but without a symbols file: it does not compile. */
const UNUSABLE_LAYOUTS = new Set(["custom"]);

/**
 * Reads `evdev.lst`: sections start with `! model`, `! layout`, `! variant`;
 * rows are `id  description`, and variant rows are `id  layout: description`.
 */
export function parseXkbRules(text: string): XkbRules {
  const rules: XkbRules = { models: [], layouts: [], variants: {} };
  let section = "";
  for (const line of text.split("\n")) {
    if (line.startsWith("!")) {
      section = line.slice(1).trim();
      continue;
    }
    const row = line.match(/^\s*(\S+)\s+(.+?)\s*$/);
    if (!row) continue;
    const [, id = "", rest = ""] = row;
    if (section === "model") {
      rules.models.push({ id, description: rest });
    } else if (section === "layout") {
      if (!UNUSABLE_LAYOUTS.has(id)) rules.layouts.push({ id, description: rest });
    } else if (section === "variant") {
      const variant = rest.match(/^([^:\s]+):\s*(.+)$/);
      if (!variant) continue;
      const [, layout = "", description = ""] = variant;
      (rules.variants[layout] ??= []).push({ id, description });
    }
  }
  rules.layouts.sort((a, b) => a.description.localeCompare(b.description));
  return rules;
}

/** Whether the list has this keyboard; an empty variant or model is the default. */
export function isListedKeyboard(rules: XkbRules, layout: string, variant: string, model: string): boolean {
  if (!rules.layouts.some((l) => l.id === layout)) return false;
  if (variant && !rules.variants[layout]?.some((v) => v.id === variant)) return false;
  return !model || rules.models.some((m) => m.id === model);
}

/** xkb's name for a layout and variant, e.g. "French (Macintosh)". */
export function keyboardDescription(rules: XkbRules | null, layout: string, variant: string): string {
  const found = variant
    ? rules?.variants[layout]?.find((v) => v.id === variant)
    : rules?.layouts.find((l) => l.id === layout);
  return found?.description ?? (variant ? `${layout} (${variant})` : layout);
}

/** A few real rows, for the browser demo, which has no `/usr/share/X11`. */
export const DEMO_XKB_RULES = `! model
  pc105           Generic 105-key PC
  pc104           Generic 104-key PC
  apple           Apple
! layout
  us              English (US)
  fr              French
  de              German
  es              Spanish
! variant
  mac             us: English (Macintosh)
  intl            us: English (US, intl., with dead keys)
  dvorak          us: English (Dvorak)
  mac             fr: French (Macintosh)
  bepo            fr: French (BEPO)
  nodeadkeys      de: German (no dead keys)
  mac             de: German (Macintosh)
  mac             es: Spanish (Macintosh)
`;
