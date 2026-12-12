// First: modules below may read files or state as they load.
import "./platform/web/install";
import { loadAppCatalog } from "./platform/shared/app-catalog";
import { attachConsoleDiskSink, installConsoleCapture } from "./core/util/console-store";
import { createShellLogWriter } from "./platform/shared/shell-log";
import { profileStartup } from "./core/util/startup-profile";
import { startStallMonitor } from "./core/util/stall-monitor";
import { startBootPhase } from "./core/util/perf-log";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DomicileProvider } from "@domicile-desktop/react/domicile-provider";
import "./ui/styles/globals.css";
import { setEngine, webEngine } from "./core/ports/engine";
import { demoVfsSeed } from "./platform/web/vfs-seed";
import { canRunIsolated } from "./core/windows/run-mode";
import { loadDataFiles } from "./platform/web/data-files";
import { setVfsSeed } from "./platform/web/web-vfs";
import { useWebCapture } from "./platform/web/capture";
import { createDemoDebian, createDemoFlatpak } from "./platform/web/package-sources";
import { setPackageSources } from "./platform/shared/package-sources";
import { setHardware } from "./platform/shared/hardware";
import { webHardware } from "./platform/web/hardware";
import { setDemoCapture } from "./core/ports/capture";
import { installDynamicFavicon } from "./platform/web/dynamic-favicon";
import { createWebVfs } from "./platform/web/vfs";
import { withVfs } from "./platform/shared/with-vfs";
import { ensureLocale } from "./core/util/i18n";
import { hideForBoot, revealAfterFirstFrame } from "./ui/fx/boot-fade";

setEngine(webEngine);
setDemoCapture(useWebCapture);
setHardware(webHardware);
setPackageSources((host) => [createDemoFlatpak(host), createDemoDebian()]);
setVfsSeed(demoVfsSeed);
installDynamicFavicon();
import { AppChromeProvider } from "./ui/components/elements/app-chrome";
import { PilotiQueryProvider } from "./platform/shared/query-client";
import { ShellErrorBoundary } from "./shell/desktop/ShellErrorBoundary";

const TextsApp = React.lazy(() =>
  import("./apps/texts/shell-host").then((m) => ({
    default: m.ShellTextsApp,
  })),
);

const CalculatorApp = React.lazy(() =>
  import("./apps/calculator/FrameCalculatorApp").then((m) => ({
    default: m.FrameCalculatorApp,
  })),
);

const ImagesApp = React.lazy(() =>
  import("./apps/images/shell-host").then((m) => ({ default: m.ShellImagesApp })),
);
const SelfiesApp = React.lazy(() =>
  import("./apps/selfies/shell-host").then((m) => ({ default: m.ShellSelfiesApp })),
);
const TerminalApp = React.lazy(() =>
  import("./apps/terminal/shell-host").then((m) => ({ default: m.FrameTerminalApp })),
);
const FilesApp = React.lazy(() =>
  import("./apps/files/frame-host").then((m) => ({ default: m.FrameFilesApp })),
);
const ApplicationsApp = React.lazy(() =>
  import("./apps/applications/frame-host").then((m) => ({ default: m.FrameApplicationsApp })),
);
const LogsApp = React.lazy(() =>
  import("./apps/logs/shell-host").then((m) => ({ default: m.FrameLogsApp })),
);
const MonitorApp = React.lazy(() =>
  import("./apps/monitor/shell-host").then((m) => ({ default: m.FrameMonitorApp })),
);

const root = document.getElementById("root");
if (root) void start(root);

async function start(root: HTMLElement) {
  const params = new URLSearchParams(window.location.search);
  const isolatedApp = params.get("piloti_app");
  // Start shipped files, locale strings and the web platform module in parallel.
  const finishFiles = startBootPhase("shipped files");
  const filesPromise = loadDataFiles()
    .catch((error) => console.error("[piloti] no shipped files", error))
    .finally(() => finishFiles("home and etc"));
  const localePromise = ensureLocale();
  const webPromise = import("./platform/web");

  if (isolatedApp && canRunIsolated(isolatedApp)) {
    // The frame's own desktop, over the same demo VFS as the shell's.
    const [, , { createBrowserDomicile }] = await Promise.all([
      filesPromise,
      localePromise,
      webPromise,
    ]);
    const domicile = createBrowserDomicile();
    const windowId = params.get("windowId") ?? "";
    const isCsd = params.get("csd") !== "0";
    const initialPath = params.get("path") ?? undefined;
    const initialPayload = initialPath;
    createRoot(root).render(
      <ShellErrorBoundary>
        <PilotiQueryProvider>
        <AppChromeProvider value={{ appId: isolatedApp, windowId, decorations: isCsd ? "client" : "server" }}>
          <DomicileProvider domicile={withVfs(domicile, createWebVfs(domicile))}>
            <React.Suspense fallback={null}>
              {isolatedApp === "calculator" ? (
                <CalculatorApp windowId={windowId} isCsd={isCsd} />
              ) : isolatedApp === "images" ? (
                <ImagesApp initialPath={initialPath} windowId={windowId} />
              ) : isolatedApp === "selfies" ? (
                <SelfiesApp windowId={windowId} />
              ) : isolatedApp === "terminal" ? (
                <TerminalApp windowId={windowId} initialPath={initialPath} />
              ) : isolatedApp === "files" ? (
                <FilesApp windowId={windowId} initialPath={initialPath} />
              ) : isolatedApp === "applications" ? (
                <ApplicationsApp windowId={windowId} initialPayload={initialPayload} />
              ) : isolatedApp === "logs" ? (
                <LogsApp windowId={windowId} />
              ) : isolatedApp === "monitor" ? (
                <MonitorApp windowId={windowId} />
              ) : (
                <TextsApp initialPath={initialPath} windowId={windowId} />
              )}
            </React.Suspense>
          </DomicileProvider>
        </AppChromeProvider>
        </PilotiQueryProvider>
      </ShellErrorBoundary>,
    );
  } else {
    const finishImport = startBootPhase("desktop module");
    const [, { createBrowserDomicile }] = await Promise.all([filesPromise, webPromise]);
    const host = createBrowserDomicile();
    installConsoleCapture();
    attachConsoleDiskSink(createShellLogWriter(host));
    startStallMonitor();
    const timed = profileStartup(host);
    const piloti = withVfs(timed, createWebVfs(timed));
    // The apps first: the shell's modules expect the catalog.
    await loadAppCatalog(piloti);
    const [{ Shell }] = await Promise.all([import("./piloti-desktop-app"), localePromise]);
    finishImport();
    const finishRender = startBootPhase("first render");
    hideForBoot(root);
    Shell(root, piloti);
    revealAfterFirstFrame(root);
    finishRender();
  }
}
