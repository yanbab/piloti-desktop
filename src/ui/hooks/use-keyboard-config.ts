/**
 * The configured keymaps and the system's keyboard list, shared by Settings ▸
 * Keyboard and the menu bar's keyboard menu.
 */
import * as React from "react";
import {
  DEFAULT_COMPOSITOR_CONFIG,
  USER_COMPOSITOR_CONFIG,
  readKeymaps,
  writeKeymaps,
  type KeymapEntry,
} from "@/core/keyboard/keymaps";
import { DEMO_XKB_RULES, XKB_RULES_PATH, parseXkbRules, type XkbRules } from "@/core/keyboard/xkb-rules";
import { hostFiles } from "@/core/files/host-files";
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

async function readFile(piloti: Piloti, path: string): Promise<string | null> {
  try {
    const res = await hostFiles(piloti).readText(path);
    return res.match({ Ok: (content) => content, Err: () => null });
  } catch {
    return null;
  }
}

/** The user's config, else the packaged one it was seeded from. */
const readConfig = async (piloti: Piloti): Promise<string> =>
  (await readFile(piloti, USER_COMPOSITOR_CONFIG)) ??
  (await readFile(piloti, DEFAULT_COMPOSITOR_CONFIG)) ??
  "{}";

async function load(piloti: Piloti): Promise<void> {
  await writes;
  const before = writes;
  const config = await readConfig(piloti);
  // A save since then is newer than what was just read.
  if (writes !== before) return;
  try {
    publish({ keymaps: readKeymaps(config), failed: false });
  } catch {
    publish({ keymaps: null, failed: true });
  }
}

/** Writes the keymaps to the user's config; the compositor applies them. */
export function saveKeymaps(piloti: Piloti, keymaps: KeymapEntry[]): Promise<void> {
  publish({ keymaps, failed: false });
  // One at a time, each on the file the one before left.
  writes = writes.then(async () => {
    try {
      const next = writeKeymaps(await readConfig(piloti), keymaps);
      await hostFiles(piloti).createDir(".config/piloti").catch(() => undefined);
      const res = await hostFiles(piloti).write(USER_COMPOSITOR_CONFIG, next);
      res.match({ Ok: () => undefined, Err: () => publish({ keymaps, failed: true }) });
    } catch {
      publish({ keymaps, failed: true });
    }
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
    const read = systemServices ? readFile(piloti, XKB_RULES_PATH) : Promise.resolve(DEMO_XKB_RULES);
    void read.then((content) => {
      if (live && content) setRules(parseXkbRules(content));
    });
    return () => {
      live = false;
    };
  }, [piloti, systemServices]);
  return rules;
}
