/** What a program may ask of its own window. */
import type { WindowPlacement } from "@/core/windows/types";

export type ClientRequest = "maximize" | "unmaximize" | "fullscreen" | "unfullscreen" | "minimize";

/** The change to the window, or `null` when there is nothing to do. */
export function clientRequestChange(
  request: ClientRequest,
  current: Pick<WindowPlacement, "fullscreen">,
  raise: () => number,
): Partial<WindowPlacement> | null {
  switch (request) {
    case "maximize":
      return { maximized: true, fullscreen: false, minimized: false, zIndex: raise() };
    case "unmaximize":
      return { maximized: false, zIndex: raise() };
    case "fullscreen":
      return { fullscreen: true, minimized: false, zIndex: raise() };
    case "unfullscreen":
      return current.fullscreen ? { fullscreen: false, zIndex: raise() } : null;
    case "minimize":
      return { minimized: true };
  }
}
