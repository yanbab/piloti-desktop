// Domicile app module: Monitor in its own process. See docs/ARCHITECTURE.md.
import * as React from "react";
import { appIconThemes, createAppDescriber } from "@/core/apps/describe-apps";
import { readStorageUsage, readSystemSample } from "@/platform/shared/system-commands";
import { mountModuleApp } from "@/apps/module-app";
import type { MonitorHost } from "@/apps/monitor/host";
import { MonitorApp } from "@/apps/monitor/MonitorApp";

// The shell draws this module's titlebar (`csd: false` in core/data/app-modules.ts).
export const main = mountModuleApp(
  { appId: "monitor", title: "Monitor", decorations: "server" },
  async (module) => {
    const describeApps = createAppDescriber(
      module,
      module.host.apps,
      appIconThemes(module.desktop.current()),
    );
    const host: MonitorHost = {
      shell: module.shell,
      // One `sh` reads /proc, as in the shell.
      readSample: (options) =>
        readSystemSample({ vfs: module.host.vfs, processes: module.processes }, options),
      readStorage: (onUsage) => readStorageUsage({ processes: module.processes }, onUsage),
      describeApps,
      simulatedProcesses: false,
    };
    return () => <MonitorApp host={host} />;
  },
);
