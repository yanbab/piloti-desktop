/** The Terminal as a Domicile app module, once `$HOME` is known (`main.tsx`). */
import type { AppMain } from "@domicile-desktop/sdk/app";
import * as React from "react";
import { openWithDefaultApp, readSystemSample } from "@/platform/shared/system-commands";
import { probeComputerInfo } from "@/platform/shared/system-info";
import { mountModuleApp } from "@/apps/module-app";
import { watchDocumentFocus } from "@/apps/document-focus";
import type { TerminalHost } from "@/apps/terminal/host";
import { XtermTerminalApp } from "@/apps/terminal/XtermTerminalApp";

// The Terminal has no toolbar, only a strip for the shell's controls; the shell lays them over it
// (`csd: true` in core/data/app-modules.ts).
export const start: AppMain = mountModuleApp(
  { appId: "terminal", title: "Terminal", decorations: "host" },
  async (module) => {
    const { host: app, files, processes, desktop, shell, instance } = module;
    const initialPath = (await module.takeOpenFile()) ?? undefined;
    const system = { files, processes } as TerminalHost["system"];
    const host: TerminalHost = {
      vfs: app.vfs,
      initialPath,
      system,
      shell,
      apps: app.apps,
      launch: (appId, payload) => app.apps.launch(appId, payload ? { payload } : undefined),
      // As any program: the file's default application, through the session.
      open: (path) => openWithDefaultApp(module, path),
      openUrl: (url) => openWithDefaultApp(module, url),
      notify: app.notify,
      desktop: {
        current: desktop.current,
        watch: desktop.watch,
        update: (patch) => {
          if (!desktop.update(patch)) console.warn("[piloti] settings: no dconf, nothing changed");
        },
      },
      computerInfo: () => probeComputerInfo({ files, processes }, false),
      readSample: () => readSystemSample({ vfs: app.vfs, processes }),
      // A module has only its own Domicile: files, processes, dbus.
      globals: { piloti: { vfs: app.vfs, files, processes }, files },
      watchFocus: watchDocumentFocus,
      onSelectAll: (listener) => {
        const onAction = (e: Event) => {
          const { windowId, actionId } = (e as CustomEvent).detail ?? {};
          if (windowId === instance && actionId === "edit:select-all") listener();
        };
        addEventListener("piloti:app-action", onAction);
        return () => removeEventListener("piloti:app-action", onAction);
      },
      onFind: (listener) => {
        const onAction = (e: Event) => {
          const { windowId, actionId } = (e as CustomEvent).detail ?? {};
          if (windowId === instance && actionId === "terminal:find") listener();
        };
        addEventListener("piloti:app-action", onAction);
        return () => removeEventListener("piloti:app-action", onAction);
      },
      simulatedProcesses: false,
    };
    return () => <XtermTerminalApp host={host} />;
  },
);
