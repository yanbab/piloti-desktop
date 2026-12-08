/** Keeps `/etc/default/keyboard` as Settings ▸ Keyboard has it. */
import * as React from "react";
import type { KeymapEntry } from "@/core/keyboard/keymaps";
import { SYSTEM_KEYBOARD_PATH, isSystemKeyboard, systemKeyboard } from "@/core/keyboard/system-keyboard";
import { hostFiles } from "@/core/files/host-files";
import { usePiloti } from "@/platform/shared/piloti";
import { writeSystemKeyboard } from "@/platform/shared/system-commands";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

// One password prompt at a time.
let queue: Promise<unknown> = Promise.resolve();

export function useSystemKeyboard() {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [failed, setFailed] = React.useState(false);

  const sync = React.useCallback(
    (keymaps: readonly KeymapEntry[], selected: string) => {
      const wanted = systemKeyboard(keymaps, selected);
      if (!systemServices || !wanted) return;
      queue = queue.then(async () => {
        try {
          const read = await hostFiles(piloti).readText(SYSTEM_KEYBOARD_PATH);
          const content = read.match({ Ok: (text) => text, Err: () => "" });
          if (isSystemKeyboard(content, wanted)) return setFailed(false);
          setFailed(!(await writeSystemKeyboard(piloti, wanted)));
        } catch {
          setFailed(true);
        }
      });
    },
    [piloti, systemServices],
  );

  return { sync, failed };
}
