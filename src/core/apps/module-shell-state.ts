/**
 * `ShellStateHost` for an app module, over its channel: it tells the shell
 * which pieces it watches, and the shell sends each when it changes.
 */
import type { createModuleChannel } from "@/core/apps/module-channel";
import type { ShellStateHost, ShellStateKey, ShellStateMap } from "@/core/ports/shell-state";

type Channel = Pick<ReturnType<typeof createModuleChannel>, "watch" | "onState">;

export function createModuleShellState(channel: Channel): ShellStateHost {
  const listeners = new Map<ShellStateKey, Set<(value: never) => void>>();
  const known = new Map<ShellStateKey, ShellStateMap[ShellStateKey]>();
  channel.onState((key, value) => {
    known.set(key, value);
    listeners.get(key)?.forEach((l) => l(value as never));
  });

  return {
    watchState(key, listener) {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      set.add(listener as (value: never) => void);
      // The first watcher of a key asks; the shell answers with it at once.
      if (set.size === 1) void channel.watch(key, true);
      else if (known.has(key)) listener(known.get(key) as never);
      return () => {
        set.delete(listener as (value: never) => void);
        if (set.size > 0) return;
        known.delete(key);
        void channel.watch(key, false);
      };
    },
  };
}
