/**
 * The clipboard's history. The compositor keeps the copies, in memory only, and
 * lists them as rows (an id, a preview, a small picture for an image); this
 * decides which rows are shown and which it is asked to drop.
 *
 * The compositor does not say when a program marked its copy as secret
 * (`x-kde-passwordManagerHint`), so a copy made while a password manager holds
 * the keyboard is taken for one: never shown, and dropped once something else
 * has been copied. Until then it must stay, or it could not be pasted.
 */

/** One copy, as Domicile's `piloti.clipboard.entries` gives it (newest first). */
export interface ClipboardEntry {
  readonly id: number;
  /** What the clipboard holds now. */
  readonly current: boolean;
  readonly image: boolean;
  /** Enough of the text to recognize it, or the image's size. */
  readonly preview: string;
  /** A small picture of an image, as a `data:` URL. */
  readonly thumbnail: string | undefined;
}

const PASSWORD_MANAGERS = [
  "keepass",
  "bitwarden",
  "1password",
  "proton-pass",
  "proton.pass",
  "protonpass",
  "org.gnome.world.secrets",
  "seahorse",
  "kwallet",
  "enpass",
  "dashlane",
  "passwordsafe",
  "password-safe",
  "qtpass",
  "buttercup",
  "authpass",
  "padloc",
];

/** Whether one of these names (desktop id, app id) is a password manager's. */
export function isPasswordManager(names: readonly (string | null | undefined)[]): boolean {
  return names.some((name) => {
    const lower = name?.toLowerCase();
    return Boolean(lower) && PASSWORD_MANAGERS.some((known) => lower!.includes(known));
  });
}

export interface ClipboardReview {
  /** The rows to show, newest first. */
  readonly shown: readonly ClipboardEntry[];
  /** The rows the compositor must forget. */
  readonly drop: readonly number[];
}

/** Follows the compositor's list from one change to the next. */
export function createClipboardKeeper(): (
  entries: readonly ClipboardEntry[],
  options: { enabled: boolean; secretSource: boolean },
) => ClipboardReview {
  let known: Set<number> | null = null;
  const secrets = new Set<number>();
  return (entries, { enabled, secretSource }) => {
    // What was copied before the first look has no known source.
    if (known && secretSource) {
      for (const entry of entries) if (entry.current && !known.has(entry.id)) secrets.add(entry.id);
    }
    known = new Set(entries.map((entry) => entry.id));
    for (const id of secrets) if (!known.has(id)) secrets.delete(id);
    return {
      shown: enabled ? entries.filter((entry) => !secrets.has(entry.id)) : [],
      // What is on the clipboard stays: dropping it would empty the clipboard.
      drop: entries.filter((entry) => !entry.current && (!enabled || secrets.has(entry.id))).map((entry) => entry.id),
    };
  };
}

/** A copy on one line: its words, without the line breaks and indents. */
export function clipboardLine(preview: string): string {
  return preview.replace(/\s+/g, " ").trim();
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** The rows holding every word typed, in the history's order. `imageWord` finds images. */
export function searchClipboard(
  entries: readonly ClipboardEntry[],
  query: string,
  imageWord = "image",
): readonly ClipboardEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return entries;
  return entries.filter((entry) => {
    const text = fold(entry.image ? `${imageWord} ${entry.preview}` : entry.preview);
    return words.every((word) => text.includes(word));
  });
}
