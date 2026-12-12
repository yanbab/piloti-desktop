import * as React from "react";
import { canonicalizeWebUrl } from "@/core/data/web-apps";
import {
  beginStartupNotification,
  endStartupNotification,
  getLaunchingApps,
  startupElapsed,
  subscribeLaunchingApps,
} from "@/core/apps/startup-notification";
import type { DesktopWindowInstance } from "./types";

/** A launch shows for at least this long, so fast built-in apps still give feedback. */
const MIN_BOUNCE_MS = 700;

/**
 * XDG Startup Notification in the window manager: the notifications themselves
 * are in `core/apps/startup-notification.ts` (any launch call can begin one);
 * here each ends when a ready window of its app appears.
 */
export function useStartupNotifications(combinedWindows: readonly DesktopWindowInstance[]) {
  const launchingApps = React.useSyncExternalStore(
    subscribeLaunchingApps,
    getLaunchingApps
  ) as string[];
  const endTimersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Launches whose window came, ready or not.
  const appearedRef = React.useRef<Set<string>>(new Set());

  React.useEffect(() => {
    const appeared = appearedRef.current;
    for (const id of appeared) if (!launchingApps.includes(id)) appeared.delete(id);
    if (launchingApps.length === 0) return;
    const shownIds = new Set(
      combinedWindows.flatMap((w) => [w.appId.toLowerCase(), (w.waylandAppId ?? "").toLowerCase()]),
    );
    const readyWindows = combinedWindows.filter((w) => w.ready !== false);
    const runningIds = new Set(
      readyWindows.flatMap((w) => [
        w.appId.toLowerCase(),
        (w.waylandAppId ?? "").toLowerCase(),
      ])
    );
    const readyWebCanonicals = new Set(
      readyWindows
        .map((w) => canonicalizeWebUrl(w.browserUrl))
        .filter((u): u is string => Boolean(u))
    );
    for (const id of launchingApps) {
      const lower = id.toLowerCase();
      const base = lower.replace(/\.desktop$/, "");
      let done = runningIds.has(lower) || runningIds.has(base);
      if (!done && id.startsWith("webview:")) {
        const canonical = canonicalizeWebUrl(id.slice("webview:".length));
        done = Boolean(canonical && readyWebCanonicals.has(canonical));
      }
      if (shownIds.has(lower) || shownIds.has(base)) {
        appeared.add(id);
      } else if (appeared.has(id)) {
        // Closed before it was ready: not a failed launch.
        endStartupNotification(id);
        continue;
      }
      if (!done) continue;
      const remaining = MIN_BOUNCE_MS - (startupElapsed(id) ?? MIN_BOUNCE_MS);
      if (remaining <= 0) {
        endStartupNotification(id);
      } else if (!endTimersRef.current.has(id)) {
        endTimersRef.current.set(
          id,
          setTimeout(() => {
            endTimersRef.current.delete(id);
            // Launched again meanwhile: the new launch waits for its own window.
            if ((startupElapsed(id) ?? MIN_BOUNCE_MS) >= MIN_BOUNCE_MS - 50) {
              endStartupNotification(id);
            }
          }, remaining)
        );
      }
    }
  }, [combinedWindows, launchingApps]);

  React.useEffect(() => {
    const timers = endTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  return { launchingApps, beginStartupNotification, endStartupNotification };
}
