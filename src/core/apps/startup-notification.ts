/**
 * XDG Startup Notification, as a plain store: the apps being launched, until a
 * window of theirs is ready or the launch fails.
 *
 * It lives below the UI so that the lowest launch calls (`launchDesktopCommand`,
 * `launchXdgEntry`) can begin a notification, whoever asked for the launch
 * (Desktop, Dock, Launcher, menu bar, Folders, a shortcut). The window manager
 * ends it when the matching window is ready (`use-startup-notifications.ts`).
 */

/** Per the spec, a launch that maps no window is over after this long. */
export const STARTUP_TIMEOUT_MS = 15_000;

import { devlog } from "@/core/devlog/devlog";

type Listener = () => void;

const listeners = new Set<Listener>();
const timeouts = new Map<string, ReturnType<typeof setTimeout>>();
const startedAt = new Map<string, number>();
let launching: readonly string[] = [];

function emit(next: readonly string[]) {
  launching = next;
  for (const listener of listeners) listener();
}

/** The apps being launched, in launch order. Stable between changes. */
export function getLaunchingApps(): readonly string[] {
  return launching;
}

export function subscribeLaunchingApps(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Starts (or restarts) the notification for `appId`; it ends on its own after the timeout. */
export function beginStartupNotification(appId: string): void {
  if (!appId) return;
  devlog("startup", "info", `begin ${appId}`);
  startedAt.set(appId, Date.now());
  const pending = timeouts.get(appId);
  if (pending) clearTimeout(pending);
  timeouts.set(
    appId,
    setTimeout(() => endStartupNotification(appId), STARTUP_TIMEOUT_MS)
  );
  if (!launching.includes(appId)) emit([...launching, appId]);
}

/** Ends the notification for `appId`. */
export function endStartupNotification(appId: string): void {
  if (launching.includes(appId)) {
    const ms = startupElapsed(appId);
    devlog("startup", "info", `end ${appId}`, ms ?? undefined);
  }
  const timer = timeouts.get(appId);
  if (timer) clearTimeout(timer);
  timeouts.delete(appId);
  startedAt.delete(appId);
  if (launching.includes(appId)) emit(launching.filter((id) => id !== appId));
}

/** Milliseconds since `appId` began launching, or `null` when it is not launching. */
export function startupElapsed(appId: string): number | null {
  const at = startedAt.get(appId);
  return at === undefined ? null : Date.now() - at;
}

/** Test helper: forget every notification. */
export function resetStartupNotifications(): void {
  for (const timer of timeouts.values()) clearTimeout(timer);
  timeouts.clear();
  startedAt.clear();
  if (launching.length > 0) emit([]);
}
