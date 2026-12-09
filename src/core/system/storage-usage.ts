/** What fills the main disk. The scripts print `name bytes` lines. */

/** Answers at once: the disk's totals and what dpkg says its packages take. */
export const STORAGE_TOTALS_SCRIPT = [
  "df -B1 --output=size,used / | awk 'NR==2 {print \"size \" $1; print \"used \" $2}'",
  "dpkg-query -W -f='${Installed-Size}\\n' 2>/dev/null | awk '{s+=$1} END {if (NR) printf \"packages %.0f\\n\", s*1024}'",
].join("; ");

/**
 * Folder by folder, side by side at low priority. A folder that takes too long
 * prints nothing and stays in "Other".
 */
export const STORAGE_FOLDERS_SCRIPT = [
  "measure() { n=$1; shift; [ -d \"$1\" ] || return 0; k=$(timeout 25 nice du -skx \"$@\" 2>/dev/null | awk 'NR==1 {print $1}'); [ -n \"$k\" ] && echo \"$n $((k * 1024))\"; }",
  "measure flatpak /var/lib/flatpak &",
  "measure userFlatpak \"$HOME/.local/share/flatpak\" &",
  "measure appData \"$HOME/.var/app\" &",
  "measure var /var --exclude=/var/lib/flatpak &",
  "measure home \"$HOME\" &",
  "measure trash \"$HOME/.local/share/Trash\" &",
  "measure cache \"$HOME/.cache\" &",
  "wait",
].join("\n");

export type StorageCategory = "documents" | "packages" | "flatpak" | "appData" | "var" | "cache" | "trash" | "other";

export interface StorageUsage {
  size: number;
  used: number;
  /** Bytes of each category known so far; they add up to `used`. */
  categories: Partial<Record<StorageCategory, number>>;
}

export function parseStorageUsage(out: string): StorageUsage | null {
  const bytes = new Map<string, number>();
  for (const line of out.split("\n")) {
    const [name, value] = line.trim().split(/\s+/);
    if (name && Number.isFinite(Number(value))) bytes.set(name, Number(value));
  }
  const size = bytes.get("size");
  const used = bytes.get("used");
  if (!size || used === undefined) return null;

  const get = (name: string) => bytes.get(name) ?? 0;
  const userFlatpak = get("userFlatpak");
  // The home folder holds the trash, the cache and some flatpaks: count them once.
  const documents = Math.max(0, get("home") - get("trash") - get("cache") - get("appData") - userFlatpak);
  const known: [StorageCategory, number][] = [
    ["documents", documents],
    ["packages", get("packages")],
    ["flatpak", get("flatpak") + userFlatpak],
    ["appData", get("appData")],
    ["var", get("var")],
    ["cache", get("cache")],
    ["trash", get("trash")],
  ];
  const categories: StorageUsage["categories"] = {};
  // dpkg's sizes are estimates: never count more than the disk holds.
  let left = used;
  for (const [name, value] of known) {
    const part = Math.min(value, left);
    if (part > 0) categories[name] = part;
    left -= part;
  }
  if (left > 0) categories.other = left;
  return { size, used, categories };
}
