import * as React from "react";
import { MenuEntryKind, watchMenu, type MenuEntry, type WatchedMenu } from "@domicile-desktop/sdk/dbusmenu";
import { getQuicklists, subscribeQuicklists } from "@/core/xdg/launcher-entry";
import { usePiloti } from "@/platform/shared/piloti";

export interface QuicklistItem {
  id: number;
  label: string;
  enabled: boolean;
  checked?: boolean;
  activate: () => void;
}

const NONE: QuicklistItem[] = [];

/** The entries an app added to its Dock icon's menu, read while `appKeys` are given. */
export function useQuicklist(appKeys: readonly string[] | undefined): QuicklistItem[] {
  const piloti = usePiloti();
  const lists = React.useSyncExternalStore(subscribeQuicklists, getQuicklists, getQuicklists);
  const list = appKeys?.map((key) => lists[key.replace(/\.desktop$/i, "").toLowerCase()]).find(Boolean);
  const [items, setItems] = React.useState<QuicklistItem[]>(NONE);

  React.useEffect(() => {
    if (!list) return;
    let watched: WatchedMenu | null = null;
    // Submenus are listed in place.
    const flatten = (entries: readonly MenuEntry[]): QuicklistItem[] =>
      entries.flatMap((entry) => {
        if (entry.kind === MenuEntryKind.Separator) return [];
        if (entry.submenu?.length) return flatten(entry.submenu);
        return [
          {
            id: entry.id,
            label: entry.label,
            enabled: entry.enabled,
            checked: entry.toggle?.checked,
            activate: () => void watched?.click(entry.id),
          },
        ];
      });
    watched = watchMenu(piloti, list, (result) =>
      result.match({ Ok: (entries) => setItems(flatten(entries)), Err: () => setItems(NONE) }),
    );
    void watched.aboutToShow(0);
    return () => {
      watched?.stop();
      setItems(NONE);
    };
  }, [piloti, list?.bus, list?.path]); // eslint-disable-line react-hooks/exhaustive-deps

  return list ? items : NONE;
}
