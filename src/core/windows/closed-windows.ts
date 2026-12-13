/** "Reopen Closed Window": what is kept of a window, and how it comes back. */
import type { DesktopWindowInstance } from "@/core/windows/types";

export interface ClosedWindow {
  appId: string;
  payload?: string;
  browserUrl?: string;
  /** The other tabs of a Browser window, to open again with it. */
  otherTabs?: string[];
}

/** `null` for another program's window: the shell cannot reopen it. */
export function closedWindow(
  window: Pick<DesktopWindowInstance, "appId" | "payload" | "browserUrl" | "browserTabs" | "waylandAppId">,
): ClosedWindow | null {
  if (window.waylandAppId) return null;
  const tabs = (window.browserTabs ?? []).map((t) => t.url).filter(Boolean);
  const browserUrl = window.browserUrl ?? tabs[0];
  const at = tabs.indexOf(browserUrl ?? "");
  if (at >= 0) tabs.splice(at, 1);
  return { appId: window.appId, payload: window.payload, browserUrl, ...(tabs.length ? { otherTabs: tabs } : {}) };
}

/** The launch that brings it back: the Browser takes its address as payload. */
export function reopenOptions(closed: ClosedWindow): { forceNew: true; payload?: string } {
  const payload = closed.appId === "browser" ? (closed.browserUrl ?? closed.payload) : closed.payload;
  return { forceNew: true, ...(payload ? { payload } : {}) };
}
