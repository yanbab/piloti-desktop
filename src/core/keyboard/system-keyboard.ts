/**
 * The system keyboard (`/etc/default/keyboard`): what the console, the login
 * screen and new users type on.
 */
import type { KeymapEntry } from "@/core/keyboard/keymaps";

export const SYSTEM_KEYBOARD_PATH = "/etc/default/keyboard";

export interface SystemKeyboard {
  /** Comma lists, the first being the one the console types. */
  layouts: string;
  variants: string;
  /** Empty: keep the system's. */
  model: string;
  options: string;
}

/** The keymaps as the system keyboard, `selected` first. */
export function systemKeyboard(keymaps: readonly KeymapEntry[], selected: string): SystemKeyboard | null {
  const first = keymaps.find((km) => km.name === selected) ?? keymaps[0];
  if (!first) return null;
  // xkb takes four layouts at most.
  const list = [first, ...keymaps.filter((km) => km !== first)].slice(0, 4);
  return {
    layouts: list.map((km) => km.layout).join(","),
    variants: list.map((km) => km.variant).join(","),
    model: first.model,
    options: first.options?.join(",") ?? "",
  };
}

/** Whether the file's content already says this. */
export function isSystemKeyboard(content: string, wanted: SystemKeyboard): boolean {
  const value = (key: string) => new RegExp(`^\\s*${key}\\s*=\\s*"?([^"#\\n]*)`, "m").exec(content)?.[1]?.trim() ?? "";
  const count = wanted.layouts.split(",").length;
  const variants = value("XKBVARIANT").split(",");
  return (
    value("XKBLAYOUT") === wanted.layouts &&
    Array.from({ length: count }, (_, i) => variants[i] ?? "").join(",") === wanted.variants &&
    (!wanted.model || value("XKBMODEL") === wanted.model) &&
    (!wanted.options || value("XKBOPTIONS") === wanted.options)
  );
}
