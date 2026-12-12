/**
 * Where an app's new windows run: in the shell, or on their own, as a Domicile
 * app module on Linux and an iframe in the browser demo. Fixed per app.
 */
import { getEngine } from "@/core/ports/engine";

export type RunIn = "shell" | "isolated";

/** Apps with both an app module (`src/apps/<id>`) and an iframe entry. */
export const ISOLATABLE_APPS: readonly string[] = [
  "applications",
  "calculator",
  "files",
  "images",
  "selfies",
  "logs",
  "monitor",
  "terminal",
  "texts",
];
const ISOLATABLE = new Set(ISOLATABLE_APPS);

/** Apps heavy enough to run on their own on Linux. */
const SEPARATE_BY_DEFAULT = new Set(["applications", "files", "images", "monitor", "terminal", "texts"]);

/** Apps that run on their own everywhere, the demo's frames too. */
const ALWAYS_SEPARATE = new Set(["logs"]);

/** Folders' windows are the app `nautilus`; its module and component are `files`. */
const runId = (appId: string) => (appId === "nautilus" ? "files" : appId);

export const canRunIsolated = (appId: string): boolean => ISOLATABLE.has(runId(appId));

export function getRunIn(windowAppId: string): RunIn {
  const appId = runId(windowAppId);
  if (!canRunIsolated(appId)) return "shell";
  // DevTools stays out of the shell, the demo included, so the shell does not carry it.
  if (ALWAYS_SEPARATE.has(appId)) return "isolated";
  // The demo's frames are not processes: nothing to gain there.
  return getEngine().capabilities.systemServices && SEPARATE_BY_DEFAULT.has(appId) ? "isolated" : "shell";
}
