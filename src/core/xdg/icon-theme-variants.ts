/**
 * Icon themes ship one folder per variant (`Yaru-olive-dark`, `Papirus-Dark`,
 * `Adwaita-blue`). The picker lists families only; the folder used follows
 * light or dark mode and the accent color.
 */

/** The names themes give each accent color, the closest first. */
const ACCENT_NAMES: Record<string, readonly string[]> = {
  blue: ["blue"],
  teal: ["teal", "prussiangreen", "viridian"],
  green: ["green", "olive", "sage"],
  yellow: ["yellow"],
  orange: ["orange"],
  red: ["red"],
  pink: ["pink", "magenta"],
  purple: ["purple", "violet"],
  graphite: ["slate", "grey", "gray"],
};

const SUFFIXES = new Set([
  "dark",
  "light",
  "bark",
  "brown",
  "wartybrown",
  ...Object.values(ACCENT_NAMES).flat(),
]);

/** `Yaru-olive-dark` is of the `Yaru` family, if `Yaru` is installed too. */
export function iconThemeFamily(name: string, installed: readonly string[]): string {
  const parts = name.split("-");
  let family = name;
  while (parts.length > 1 && SUFFIXES.has(parts[parts.length - 1]!.toLowerCase())) {
    parts.pop();
    const base = parts.join("-").toLowerCase();
    family = installed.find((n) => n.toLowerCase() === base) ?? family;
  }
  return family;
}

export const iconThemeFamilies = (installed: readonly string[]): string[] => [
  ...new Set(installed.map((name) => iconThemeFamily(name, installed))),
];

/** The installed folder of a theme's family that suits the mode and the accent. */
export function iconThemeVariant(
  theme: string,
  installed: readonly string[],
  dark: boolean,
  accent: string,
): string {
  const family = iconThemeFamily(theme, installed);
  const mode = dark ? "dark" : "light";
  const colors = ACCENT_NAMES[accent] ?? [];
  const wanted = [
    ...colors.flatMap((color) => [`${family}-${color}-${mode}`, `${family}-${color}`]),
    `${family}-${mode}`,
    family,
  ];
  for (const name of wanted) {
    const found = installed.find((n) => n.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return theme;
}
