/**
 * Opening apps, web addresses and files: carries out the plans of
 * `launch-plan.ts`, `entry-launch.ts` and `open-url.ts` on what the window
 * manager lends (`LaunchHost`). No React here, so all of it is tested.
 */
import type { DesktopSettings } from "@/core/config/desktop-settings";
import { resolveAppModuleByUrl } from "@/core/data/app-modules";
import { APP_CATALOG, type BuiltinAppId } from "@/core/data/catalog";
import { BROWSER_DEMO_HOME_URL, BROWSER_HOME_URL, normalizeWebUrl } from "@/core/windows/browser-url";
import { reopenOptions, type ClosedWindow } from "@/core/windows/closed-windows";
import { shellLine } from "@/core/windows/command-line";
import { planEntryLaunch, planFileLaunch } from "@/core/windows/entry-launch";
import { createRepeatGuard, planLaunch, type LaunchContext, type LaunchRequest } from "@/core/windows/launch-plan";
import { newShellWindow } from "@/core/windows/new-shell-window";
import { planOpenUrl, type OpenUrlRequest } from "@/core/windows/open-url";
import { DOCUMENT_SCOPED_APP_IDS, lookupSpatialWindowBounds } from "@/core/windows/spatial-window-bounds";
import type { DesktopWindowInstance } from "@/core/windows/types";
import { getDockInset } from "@/core/windows/window-presentation";
import { logAppLaunch } from "@/core/util/perf-log";
import type { XdgDesktopEntry } from "xdg-desktop-entry";

export interface LaunchHost {
  /** Every window there is, one just opened included. */
  windows(): readonly DesktopWindowInstance[];
  settings: Pick<DesktopSettings, "activeWorkspace" | "workspaceCount" | "savedWindowBounds" | "installedWebApps">;
  screen: { width: number; height: number };
  programs: LaunchContext["programs"];
  runIn: LaunchContext["runIn"];
  compositor: boolean;
  systemServices: boolean;

  /** Closes the launcher, the Overview… */
  clearOverlays(): void;
  /** Shows that `appId` is starting. */
  notifyStart(appId: string): void;
  nextWindowNumber(): number;
  nextZ(): number;
  goToWorkspace(workspace: number): void;

  focusWindow(windowId: string): void;
  patchWindow(windowId: string, patch: Partial<DesktopWindowInstance>): void;
  /** Adds a window of the shell and gives it the keyboard. */
  addWindow(window: DesktopWindowInstance, request: LaunchRequest): void;
  openTab(windowId: string, url: string): void;
  /** Asks the engine for a web window; `browser` says it is to be ours, with tabs. */
  openWebWindow(url: string, options: { browser: boolean }): void;
  openWebApp(url: string, id: string): void;
  /** The title to show for an address or app until its page gives one. */
  expectTitle(key: string, title: string): void;
  /** The tabs the next Browser window opens with. */
  expectTabs(tabs: string[] | null): void;

  /** Whether a module could start. */
  openModule(app: BuiltinAppId, payload?: string): Promise<boolean>;
  /** Gives App Market a link while it is open. */
  sendLink(window: { id: string; isModule: boolean }, appId: string, link: string): void;
  runProgram(argv: readonly string[]): void;
  runEntry(entry: XdgDesktopEntry, actionId?: string, files?: string[]): void;
  /** The last window closed, taken off the list. */
  takeClosedWindow(): ClosedWindow | undefined;
}

/** The windows with a new one, unless the app already got one for the same request. */
export function withNewWindow(
  windows: DesktopWindowInstance[],
  added: DesktopWindowInstance,
  request: LaunchRequest,
): DesktopWindowInstance[] {
  const taken =
    !request.forceNew &&
    windows.some(
      (w) =>
        w.appId === added.appId &&
        (!DOCUMENT_SCOPED_APP_IDS.has(added.appId) || !request.payload || w.payload === request.payload),
    );
  return taken ? windows : [...windows, added];
}

/** `getHost` is asked at each launch: what it returns may change between two. */
export function createLauncher(getHost: () => LaunchHost, repeated = createRepeatGuard()) {
  const launchApp = (appId: string, request: LaunchRequest = {}): void => {
    const host = getHost();
    const definition = APP_CATALOG.find((a) => a.id === appId);
    const plan = planLaunch(appId, request, {
      windows: host.windows(),
      definition,
      programs: host.programs,
      runIn: host.runIn,
      systemServices: host.systemServices,
      browserUrl:
        normalizeWebUrl(request.payload ?? "") ?? (host.compositor ? BROWSER_HOME_URL : BROWSER_DEMO_HOME_URL),
    });
    if (plan.kind === "instead") return launchApp(plan.appId, plan.options);
    host.clearOverlays();
    logAppLaunch(appId, request.payload);

    switch (plan.kind) {
      case "focus": {
        // App Market is told about a link by message, not through the payload read at start.
        const link = appId === "applications" ? request.payload : undefined;
        if (plan.patch && !link) host.patchWindow(plan.windowId, plan.patch);
        if (plan.openTab) host.openTab(plan.windowId, plan.openTab);
        host.focusWindow(plan.windowId);
        if (link) {
          const open = host.windows().find((w) => w.id === plan.windowId);
          host.sendLink({ id: plan.windowId, isModule: Boolean(resolveAppModuleByUrl(open?.browserUrl)) }, appId, link);
        }
        return;
      }
      case "browser":
        // Our own browser window, not an external browser.
        host.notifyStart("browser");
        host.openWebWindow(plan.url, { browser: true });
        return;
      case "module":
        if (repeated(`module:${plan.builtin}::${request.payload ?? ""}`)) return;
        host.notifyStart(appId);
        void host
          .openModule(plan.builtin, request.payload)
          .catch(() => false)
          .then((opened) => {
            // No module installed: open it in the shell after all.
            if (!opened) launchApp(appId, { ...request, inShell: true });
          });
        return;
      case "shell": {
        const { settings } = host;
        const resolvedAppId = definition?.id ?? plan.builtin;
        const added = newShellWindow({
          id: `shell:${plan.builtin}-${host.nextWindowNumber()}`,
          appId: resolvedAppId,
          builtin: plan.builtin,
          definition: definition ?? APP_CATALOG.find((a) => a.id === plan.builtin) ?? APP_CATALOG[0]!,
          payload: request.payload,
          isolated: plan.isolated,
          forceCsd: request.forceCsd,
          remembered: lookupSpatialWindowBounds(settings.savedWindowBounds, {
            appId: resolvedAppId,
            payload: request.payload,
          }),
          windows: host.windows(),
          screen: host.screen,
          bottomInset: getDockInset(host.screen.height),
          workspaces: { active: settings.activeWorkspace, count: settings.workspaceCount },
          zIndex: host.nextZ(),
        });
        host.notifyStart(resolvedAppId);
        if (added.workspace !== settings.activeWorkspace) host.goToWorkspace(added.workspace);
        host.addWindow(added, request);
        return;
      }
      case "program": {
        const [program, flag, ...inTerminal] = plan.argv;
        if (program === "kitty" && flag === "-e" && inTerminal.length > 0) {
          return launchApp("terminal", { payload: `exec:${shellLine(inTerminal)}`, forceNew: true });
        }
        if (!request.forceNew && repeated(`${appId.toLowerCase()}::${request.payload ?? ""}`)) return;
        host.notifyStart(appId);
        host.runProgram(plan.argv);
      }
    }
  };

  const runInTerminal = (command: string) => launchApp("terminal", { payload: `exec:${command}`, forceNew: true });

  const openWebUrl = (rawUrl: string, request: OpenUrlRequest = {}): void => {
    const url = normalizeWebUrl(rawUrl);
    if (!url) return;
    const host = getHost();
    host.clearOverlays();
    const plan = planOpenUrl(url, request, { windows: host.windows(), webApps: host.settings.installedWebApps });
    if (plan.kind === "focus") return host.focusWindow(plan.windowId);
    console.info("[Piloti] openWebUrl", url);
    host.notifyStart(plan.notify);
    if (plan.title) {
      host.expectTitle(plan.appId ?? url, plan.title);
      host.expectTitle(url, plan.title);
    }
    if (plan.kind === "app") host.openWebApp(url, plan.appId ?? url);
    else if (plan.kind === "tab") {
      host.openTab(plan.windowId, url);
      host.focusWindow(plan.windowId);
    } else host.openWebWindow(url, { browser: !plan.appId });
  };

  const launchXdgApp = (entry: XdgDesktopEntry, actionId?: string): void => {
    const host = getHost();
    host.clearOverlays();
    logAppLaunch(entry.desktopId, actionId);
    const plan = planEntryLaunch(entry, { systemServices: host.systemServices, actionId });
    if (plan.kind === "web-app") openWebUrl(plan.url, { asApp: true, title: plan.title });
    else if (plan.kind === "builtin") launchApp(plan.appId, plan.forceCsd ? { forceCsd: true } : undefined);
    else if (plan.kind === "terminal") runInTerminal(plan.command);
    // It begins the startup notification, and ends it if the app fails.
    else host.runEntry(entry, actionId);
  };

  const openFileWithXdgApp = (entry: XdgDesktopEntry, path: string): void => {
    const host = getHost();
    host.clearOverlays();
    logAppLaunch(entry.desktopId);
    const plan = planFileLaunch(entry, path);
    if (plan.kind === "terminal") runInTerminal(plan.command);
    else host.runEntry(entry, undefined, [path]);
  };

  const reopenLastClosedWindow = (): boolean => {
    const host = getHost();
    const last = host.takeClosedWindow();
    if (!last) return false;
    if (last.appId === "browser") host.expectTabs(last.otherTabs ?? null);
    launchApp(last.appId, reopenOptions(last));
    return true;
  };

  return { launchApp, launchXdgApp, openFileWithXdgApp, openWebUrl, reopenLastClosedWindow };
}
