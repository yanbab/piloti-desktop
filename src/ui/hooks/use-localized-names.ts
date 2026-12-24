import * as React from "react";
import type { IconGridItem } from "@/core/files/desktop-icons";
import {
  isLocalizedFolderName,
  localizedFallbackName,
  readLocalizedTitle,
} from "@/core/files/localized-names";
import { usePiloti } from "@/platform/shared/piloti";
import { normalizeVfsPath } from "@/core/files/vfs-paths";
import { getContentLocale } from "@/core/util/i18n";

/** Shows macOS `Name.localized` folders under their translated name (`.localized/<lang>.strings`). */
export function useLocalizedNames(items: readonly IconGridItem[]): readonly IconGridItem[] {
  const piloti = usePiloti();
  const [titles, setTitles] = React.useState<Record<string, string>>({});
  const folders = React.useMemo(
    () => items.filter((item) => item.kind === "directory" && isLocalizedFolderName(item.name)),
    [items],
  );

  React.useEffect(() => {
    if (folders.length === 0) return;
    let stale = false;
    const locale = getContentLocale();
    void Promise.all(
      folders.map(
        async (item) =>
          [
            item.path,
            await readLocalizedTitle(normalizeVfsPath(item.path), item.name, locale, (p) => piloti.vfs.read(p)),
          ] as const,
      ),
    ).then((read) => {
      if (stale) return;
      setTitles((prev) => (read.every(([path, title]) => prev[path] === title) ? prev : { ...prev, ...Object.fromEntries(read) }));
    });
    return () => {
      stale = true;
    };
  }, [folders, piloti]);

  return React.useMemo(
    () =>
      folders.length === 0
        ? items
        : items.map((item) =>
            item.kind === "directory" && isLocalizedFolderName(item.name)
              ? { ...item, displayName: titles[item.path] ?? localizedFallbackName(item.name) }
              : item,
          ),
    [folders.length, items, titles],
  );
}
