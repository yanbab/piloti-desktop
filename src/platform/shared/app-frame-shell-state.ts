/** `ShellStateHost` for an app in the demo's iframe: the page around it answers. */
import type { ShellStateHost, ShellStateKey } from "@/core/ports/shell-state";
import { parseShellState } from "@/core/ports/shell-state";
import { postToShell, type ShellToAppMessage } from "@/platform/shared/app-bridge";

export function createFrameShellState(windowId: string): ShellStateHost {
  const listeners = new Map<ShellStateKey, Set<(value: never) => void>>();
  const known = new Map<ShellStateKey, unknown>();
  const onMessage = (e: MessageEvent) => {
    const data = e.data as ShellToAppMessage | undefined;
    if (data?.type !== "piloti:shell-state") return;
    const value = parseShellState(data.key, data.value);
    if (value === undefined) return;
    known.set(data.key, value);
    listeners.get(data.key)?.forEach((l) => l(value as never));
  };
  const request = (key: ShellStateKey, on: boolean) =>
    postToShell({ type: "piloti:shell-request", windowId, request: { do: "watch-state", key, on } });
  return {
    watchState(key, listener) {
      const set = listeners.get(key) ?? new Set();
      listeners.set(key, set);
      if (listeners.size === 1 && set.size === 0) window.addEventListener("message", onMessage);
      set.add(listener as (value: never) => void);
      // The first listener asks; the page answers with the value at once.
      if (set.size === 1) request(key, true);
      else if (known.has(key)) listener(known.get(key) as never);
      return () => {
        set.delete(listener as (value: never) => void);
        if (set.size > 0) return;
        listeners.delete(key);
        known.delete(key);
        request(key, false);
        if (listeners.size === 0) window.removeEventListener("message", onMessage);
      };
    },
  };
}
