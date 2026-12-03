/** Adds to each measured start what the renderers grew by (Linux, Devtools ▸ Apps). */
import * as React from "react";
import { onAppLaunch, onAppReady, setAppMemory } from "@/core/util/perf-log";
import type { Piloti } from "@/platform/shared/piloti";
import { readProcessMemory, readRendererMemory } from "@/platform/shared/system-commands";

/** A renderer goes on allocating after its first drawing. */
const SETTLE_MS = 3000;
/** Drop pending launch baselines if an app never becomes ready. */
const LAUNCH_EXPIRE_MS = 30_000;

export function useAppMemory(piloti: Piloti, enabled: boolean): void {
  React.useEffect(() => {
    if (!enabled) return;
    const before = new Map<string, ReturnType<typeof readRendererMemory>>();
    const timers = new Set<number>();
    const expiryTimers = new Map<string, number>();

    const scheduleTimer = (fn: () => void, ms: number): number => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        fn();
      }, ms);
      timers.add(id);
      return id;
    };

    const stopLaunch = onAppLaunch((appId) => {
      const prevExpiry = expiryTimers.get(appId);
      if (prevExpiry !== undefined) {
        window.clearTimeout(prevExpiry);
        timers.delete(prevExpiry);
      }
      before.set(appId, readRendererMemory(piloti));
      const expId = scheduleTimer(() => {
        expiryTimers.delete(appId);
        before.delete(appId);
      }, LAUNCH_EXPIRE_MS);
      expiryTimers.set(appId, expId);
    });

    const stopReady = onAppReady((timing) => {
      const start = before.get(timing.appId);
      before.delete(timing.appId);
      const expId = expiryTimers.get(timing.appId);
      if (expId !== undefined) {
        window.clearTimeout(expId);
        timers.delete(expId);
        expiryTimers.delete(timing.appId);
      }
      if (!start) return;
      scheduleTimer(() => {
        if (timing.pid) {
          void readProcessMemory(piloti, timing.pid).then((kb) => {
            if (kb) setAppMemory(timing, kb);
          });
          return;
        }
        void Promise.all([start, readRendererMemory(piloti)]).then(([from, to]) => {
          if (from && to) setAppMemory(timing, to.totalKb - from.totalKb);
        });
      }, SETTLE_MS);
    });

    return () => {
      stopLaunch();
      stopReady();
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
      expiryTimers.clear();
      before.clear();
    };
  }, [piloti, enabled]);
}
