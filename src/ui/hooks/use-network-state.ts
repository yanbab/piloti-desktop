/** The wired connections and VPNs: one poll for the menu bar and the control panel. */
import * as React from "react";
import { usePiloti, type Piloti } from "@/platform/shared/piloti";
import { readNetworkState, type NetworkState } from "@/platform/shared/system-commands";
import { useCapabilities } from "@/ui/hooks/use-capabilities";

const REFRESH_MS = 10_000;

let current: NetworkState | null = null;
let timer: number | undefined;
/** The last read asked for: an older one ending later is dropped. */
let asked = 0;
const listeners = new Set<() => void>();

export async function refreshNetworkState(piloti: Piloti): Promise<void> {
  const mine = ++asked;
  const next = await readNetworkState(piloti).catch(() => null);
  if (mine !== asked || JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  for (const listener of [...listeners]) listener();
}

const none = () => () => {};

/** `null` until it is read, and where there is no NetworkManager. */
export function useNetworkState(): NetworkState | null {
  const piloti = usePiloti();
  const { systemServices } = useCapabilities();
  const subscribe = React.useCallback(
    (listener: () => void) => {
      listeners.add(listener);
      if (timer === undefined) {
        void refreshNetworkState(piloti);
        timer = window.setInterval(() => void refreshNetworkState(piloti), REFRESH_MS);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size > 0) return;
        window.clearInterval(timer);
        timer = undefined;
      };
    },
    [piloti],
  );
  return React.useSyncExternalStore(systemServices ? subscribe : none, () => current);
}
