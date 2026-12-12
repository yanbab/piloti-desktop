/** "Reopen Closed Window": what is kept of a window, and how it comes back. */
import type { DesktopWindowInstance } from "@/core/windows/types";

export interface ClosedWindow {
  appId: string;
  payload?: string;
  browserUrl?: string;
}

/** `null` for another program's window: the shell cannot reopen it. */
export function closedWindow(
  window: Pick<DesktopWindowInstance, "appId" | "payload" | "browserUrl" | "browserTabs" | "waylandAppId">,
): ClosedWindow | null {
  if (window.waylandAppId) return null;
  const browserUrl = window.browserUrl ?? window.browserTabs?.find((t) => t.url)?.url;
  return { appId: window.appId, payload: window.payload, browserUrl };
}

/** The launch that brings it back: the Browser takes its address as payload. */
export function reopenOptions(closed: ClosedWindow): { forceNew: true; payload?: string } {
  const payload = closed.appId === "browser" ? (closed.browserUrl ?? closed.payload) : closed.payload;
  return { forceNew: true, ...(payload ? { payload } : {}) };
}
