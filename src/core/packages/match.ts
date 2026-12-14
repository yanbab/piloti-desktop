/** Matching and ordering package lists. */
import type { PackageEntry } from "@/core/ports/package-source";

export const matches = (entry: PackageEntry, query: string): boolean => {
  const q = query.trim().toLowerCase();
  return (
    !q ||
    entry.name.toLowerCase().includes(q) ||
    entry.id.toLowerCase().includes(q) ||
    (entry.summary?.toLowerCase().includes(q) ?? false)
  );
};

const collator = new Intl.Collator();

export const sortByName = (entries: readonly PackageEntry[]): PackageEntry[] =>
  [...entries].sort((a, b) => collator.compare(a.name, b.name));

/** The named one first, then names that start with the words, that hold them, then summaries. */
export function rankEntries(entries: readonly PackageEntry[], query: string): PackageEntry[] {
  const q = query.trim().toLowerCase();
  const score = ({ id, name }: PackageEntry) => {
    const names = [id.toLowerCase(), name.toLowerCase()];
    if (names.includes(q)) return 0;
    if (names.some((n) => n.startsWith(q))) return 1;
    return names.some((n) => n.includes(q)) ? 2 : 3;
  };
  const scored = entries.map((entry) => ({ entry, score: score(entry) }));
  return scored
    .sort((a, b) => a.score - b.score || a.entry.id.length - b.entry.id.length || collator.compare(a.entry.id, b.entry.id))
    .map(({ entry }) => entry);
}

/** What is installed and matches, then what the search found: each once. */
export function mergeSearch(
  installed: readonly PackageEntry[],
  found: readonly PackageEntry[],
  query: string,
): PackageEntry[] {
  const byId = new Map<string, PackageEntry>();
  for (const entry of found) byId.set(entry.id, entry);
  for (const entry of installed) if (byId.has(entry.id) || matches(entry, query)) byId.set(entry.id, entry);
  return rankEntries([...byId.values()], query);
}

/** How an AppStream id is compared between sources: `org.videolan.VLC` is `org.videolan.vlc.desktop`. */
export const appIdKey = (id: string): string => id.trim().toLowerCase().replace(/\.desktop$/, "");
