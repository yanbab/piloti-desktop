/**
 * The configured keymaps and the system's keyboard list, shared by Settings ▸
 * Keyboard and the menu bar's keyboard menu.
 */
import * as React from "react";
import {
  readKeymaps,
  writeKeymaps,
  type KeymapEntry,
} from "@/core/keyboard/keymaps";
import { DEMO_XKB_RULES, XKB_RULES_PATH, parseXkbRules, type XkbRules } from "@/core/keyboard/xkb-rules";
import { readCompositorConfig, updateCompositorConfig } from "@/core/config/compositor-config";
import { hostFiles } from "@/core/files/host-files";
import { readHostText } from "@/core/files/host-result";
import { usePiloti, type Piloti } from "@/platform/shared/piloti";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

export interface KeyboardConfig {
  /** `null` until read, or when the file cannot be read. */
  keymaps: KeymapEntry[] | null;
  /** The file is there but is not valid JSON, or a write failed. */
  failed: boolean;
}

let state: KeyboardConfig = { keymaps: null, failed: false };
const listeners = new Set<() => void>();
let writes: Promise<unknown> = Promise.resolve();

function publish(next: KeyboardConfig): void {
  state = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

async function load(piloti: Piloti): Promise<void> {
  await writes;
  const before = writes;
  try {
    const config = await readCompositorConfig(hostFiles(piloti));
    // A save since then is newer than what was just read.
    if (writes !== before) return;
    publish({ keymaps: readKeymaps(config), failed: false });
  } catch (error) {
    if (writes !== before) return;
    console.warn("[Piloti] keyboard layouts not read", error);
    publish({ keymaps: null, failed: true });
  }
}

/** Writes the keymaps to the user's config; the compositor applies them. */
export function saveKeymaps(piloti: Piloti, keymaps: KeymapEntry[]): Promise<void> {
  publish({ keymaps, failed: false });
  writes = updateCompositorConfig(hostFiles(piloti), (config) => writeKeymaps(config, keymaps)).catch((error) => {
    console.warn("[Piloti] keyboard layouts not saved", error);
    publish({ keymaps, failed: true });
  });
  return writes as Promise<void>;
}

export function useKeyboardConfig(): KeyboardConfig {
  const piloti = usePiloti();
  React.useEffect(() => void load(piloti), [piloti]);
  return React.useSyncExternalStore(subscribe, () => state);
}

/** The keyboards the system knows; `null` until read. */
export function useXkbRules(): XkbRules | null {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const [rules, setRules] = React.useState<XkbRules | null>(null);
  React.useEffect(() => {
    let live = true;
    const read = systemServices ? readHostText(hostFiles(piloti), XKB_RULES_PATH) : Promise.resolve(DEMO_XKB_RULES);
    void read.then((content) => {
      if (live && content) setRules(parseXkbRules(content));
    }).catch((error) => console.warn("[Piloti] keyboard list not read", error));
    return () => {
      live = false;
    };
  }, [piloti, systemServices]);
  return rules;
}
