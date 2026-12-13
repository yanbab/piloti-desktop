/**
 * How a window runs, for DevTools: drawn by the shell's React tree, in a demo
 * iframe, as a Domicile app module or web page, or as a native client
 * (Wayland, or X11 through xwayland-satellite).
 */
import { DEMO_APP_URL_PREFIX, moduleInstance } from "@/core/data/app-modules";
import type { PilotiWindowKind } from "@/core/ports/shell-api";
import { _ } from "@/core/util/i18n";
import type { DesktopWindowInstance } from "@/core/windows/types";

export type WindowKind =
  | "shell"
  | "frame"
  | "module"
  | "web-app"
  | "web-page"
  | "wayland"
  | "x11"
  | "simulated";

type KindFields = Pick<
  DesktopWindowInstance,
  "builtinComponent" | "isolated" | "browserWindowId" | "browserUrl" | "browserIsApp" | "waylandAppId"
>;

/** The process X11 clients reach the compositor through (`ps -o comm` cuts it to 15). */
const isX11Bridge = (processName: string | undefined) =>
  Boolean(processName?.startsWith("xwayland-sat"));

/**
 * `compositor`: native clients are real (else the demo simulates them).
 * `processName`: the command of the window's `pid`, when known.
 */
export function windowKind(
  win: KindFields,
  { compositor, processName }: { compositor: boolean; processName?: string },
): WindowKind {
  if (win.waylandAppId) {
    if (!compositor) return "simulated";
    return isX11Bridge(processName) ? "x11" : "wayland";
  }
  if (win.browserWindowId) {
    if (win.browserIsApp && win.browserUrl?.startsWith("domicile://app-")) return "module";
    if (win.browserIsApp && win.browserUrl?.startsWith(DEMO_APP_URL_PREFIX)) return "frame";
    return win.browserIsApp ? "web-app" : "web-page";
  }
  if (win.builtinComponent && win.isolated) return "frame";
  return "shell";
}

/**
 * What the public API calls a window (`piloti.desktop.windows`): a Wayland or
 * X11 client (`native`), an app module (its own process, or the demo's
 * iframe), a web page, or a built-in app of the shell.
 */
export function publicWindowKind(
  w: Pick<DesktopWindowInstance, "pid" | "waylandAppId" | "isolated" | "browserUrl">,
): PilotiWindowKind {
  if (w.pid || w.waylandAppId) return "native";
  if (w.isolated || moduleInstance(w.browserUrl) || w.browserUrl?.startsWith(DEMO_APP_URL_PREFIX)) {
    return "module";
  }
  return w.browserUrl ? "web" : "shell";
}
