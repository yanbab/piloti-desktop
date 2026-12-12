import * as React from "react";
import {
  createClipboardKeeper,
  isPasswordManager,
  type ClipboardEntry,
} from "@/core/clipboard/clipboard-history";
import { usePiloti, type Piloti } from "@/platform/shared/piloti";

/** The names of the window the last copy came from: the one holding the keyboard. */
function focusedNames(piloti: Piloti): (string | null | undefined)[] {
  const id = piloti.windows.focused;
  if (!id) return [];
  const client = piloti.windows.list.find((w) => w.appId === id);
  return [id, client?.desktopId, client?.sandboxAppId];
}

/**
 * The copies to show, newest first. Mounted for the whole session: it also has
 * the compositor forget passwords, and everything while `enabled` is false.
 */
export function useClipboardEntries(enabled: boolean): readonly ClipboardEntry[] {
  const piloti = usePiloti();
  const [entries, setEntries] = React.useState<readonly ClipboardEntry[]>([]);
  const [keeper] = React.useState(createClipboardKeeper);

  React.useEffect(() => {
    const { clipboard } = piloti;
    const review = () => {
      if (!clipboard.entries) return;
      const { shown, drop } = keeper(clipboard.entries, {
        enabled,
        secretSource: isPasswordManager(focusedNames(piloti)),
      });
      setEntries(shown);
      for (const id of drop) clipboard.remove(id);
    };
    review();
    return clipboard.on("change", review);
  }, [enabled, keeper, piloti]);

  return entries;
}
